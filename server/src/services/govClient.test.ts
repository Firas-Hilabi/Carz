import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderName } from '@carz/shared';
import { checkCredit, checkIdentity, resetBreakers, type CallContext } from './govClient.js';

interface RecordedAttempt {
  provider: ProviderName;
  attemptNumber: number;
  outcome: string;
  httpStatus: number | null;
  errorClass: string | null;
}

function context(): CallContext & { attempts: RecordedAttempt[] } {
  const attempts: RecordedAttempt[] = [];
  return {
    correlationId: 'test-correlation',
    attempts,
    recordAttempt: (attempt) =>
      attempts.push({
        provider: attempt.provider,
        attemptNumber: attempt.attemptNumber,
        outcome: attempt.outcome,
        httpStatus: attempt.httpStatus,
        errorClass: attempt.errorClass,
      }),
  };
}

const VALID_IDENTITY = {
  status: 'verified',
  nameMatchScore: 0.97,
  dobMatch: true,
  idExpiryDate: '2031-01-01',
};

const VALID_CREDIT = {
  bureauStatus: 'ok',
  creditScore: 720,
  monthlyIncomeSar: 25_000,
  existingMonthlyObligationsSar: 1_500,
};

const IDENTITY_PARAMS = {
  nationalId: '1023400015',
  fullName: 'Test Applicant',
  dateOfBirth: '1990-01-01',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('govClient — identity', () => {
  beforeEach(() => {
    resetBreakers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps a verified response through to a verified outcome', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(VALID_IDENTITY)));
    const ctx = context();

    const result = await checkIdentity(IDENTITY_PARAMS, ctx);

    expect(result.outcome).toBe('verified');
    expect(result.nameMatchScore).toBe(0.97);
    expect(result.failureReason).toBeNull();
    expect(ctx.attempts).toHaveLength(1);
  });

  it('preserves a definitive negative as not_verified, not as unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(json({ ...VALID_IDENTITY, status: 'not_verified', nameMatchScore: 0.1 })),
    );

    const result = await checkIdentity(IDENTITY_PARAMS, context());

    expect(result.outcome).toBe('not_verified');
  });

  it('treats a malformed HTTP 200 as unavailable rather than as success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(json({ status: 'PROBABLY_FINE', nameMatchScore: 'high' })),
    );
    const ctx = context();

    const result = await checkIdentity(IDENTITY_PARAMS, ctx);

    expect(result.outcome).toBe('unavailable');
    expect(result.failureReason).toMatch(/did not match the agreed format/i);
    expect(ctx.attempts).toHaveLength(1);
    expect(ctx.attempts[0]?.errorClass).toBe('schema');
  });

  it('retries a 5xx and reports success once the provider recovers', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ error: 'INTERNAL' }, 500))
      .mockResolvedValueOnce(json({ error: 'INTERNAL' }, 500))
      .mockResolvedValue(json(VALID_IDENTITY));
    vi.stubGlobal('fetch', fetchMock);
    const ctx = context();

    const result = await checkIdentity(IDENTITY_PARAMS, ctx);

    expect(result.outcome).toBe('verified');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(ctx.attempts.map((a) => a.outcome)).toEqual(['error', 'error', 'success']);
    expect(ctx.attempts[0]?.httpStatus).toBe(500);
  });

  it('gives up on a persistent 503 and reports unavailable', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ error: 'SERVICE_UNAVAILABLE' }, 503));
    vi.stubGlobal('fetch', fetchMock);
    const ctx = context();

    const result = await checkIdentity(IDENTITY_PARAMS, ctx);

    expect(result.outcome).toBe('unavailable');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(ctx.attempts).toHaveLength(3);
  });

  it('never retries a 4xx', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ error: 'INVALID_REQUEST' }, 400));
    vi.stubGlobal('fetch', fetchMock);
    const ctx = context();

    const result = await checkIdentity(IDENTITY_PARAMS, ctx);

    expect(result.outcome).toBe('unavailable');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(ctx.attempts[0]?.errorClass).toBe('http_4xx');
  });

  it('times out a provider that hangs, rather than waiting on it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((_url: string, init: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        });
      }),
    );
    const ctx = context();

    const startedAt = Date.now();
    const result = await checkIdentity(IDENTITY_PARAMS, ctx);

    expect(result.outcome).toBe('unavailable');
    expect(result.failureReason).toMatch(/did not respond/i);
    expect(Date.now() - startedAt).toBeLessThan(2_000);
    expect(ctx.attempts.every((a) => a.errorClass === 'timeout')).toBe(true);
  });

  it('reports a network-level failure as unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    const result = await checkIdentity(IDENTITY_PARAMS, context());

    expect(result.outcome).toBe('unavailable');
  });

  it('opens the circuit after repeated failures and stops calling the provider', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ error: 'DOWN' }, 503));
    vi.stubGlobal('fetch', fetchMock);

    for (let i = 0; i < 3; i++) {
      await checkIdentity(IDENTITY_PARAMS, context());
    }
    const callsBefore = fetchMock.mock.calls.length;

    const ctx = context();
    const result = await checkIdentity(IDENTITY_PARAMS, ctx);

    expect(result.outcome).toBe('unavailable');
    expect(result.failureReason).toMatch(/known outage/i);
    expect(fetchMock.mock.calls.length).toBe(callsBefore);
  });
});

describe('govClient — credit', () => {
  beforeEach(() => {
    resetBreakers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps a healthy bureau response to verified', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(VALID_CREDIT)));

    const result = await checkCredit({ nationalId: '1023400015' }, context());

    expect(result.outcome).toBe('verified');
    expect(result.creditScore).toBe(720);
  });

  it('treats "no record" as a definitive answer, not as an outage', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json({
          bureauStatus: 'no_record',
          creditScore: null,
          monthlyIncomeSar: null,
          existingMonthlyObligationsSar: null,
        }),
      ),
    );

    const result = await checkCredit({ nationalId: '1023400015' }, context());

    expect(result.outcome).toBe('not_verified');
  });

  it('treats a thin file as ambiguous', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(json({ ...VALID_CREDIT, bureauStatus: 'thin_file' })),
    );

    const result = await checkCredit({ nationalId: '1023400015' }, context());

    expect(result.outcome).toBe('ambiguous');
  });

  it('reports the bureau being down as unavailable with a usable reason', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ error: 'DOWN' }, 503)));

    const result = await checkCredit({ nationalId: '1023400015' }, context());

    expect(result.outcome).toBe('unavailable');
    expect(result.creditScore).toBeNull();
    expect(result.failureReason).toBeTruthy();
  });

  it('keeps the two providers on independent circuits', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ error: 'DOWN' }, 503)));
    for (let i = 0; i < 3; i++) {
      await checkIdentity(IDENTITY_PARAMS, context());
    }

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(VALID_CREDIT)));
    const result = await checkCredit({ nationalId: '1023400015' }, context());

    expect(result.outcome).toBe('verified');
  });
});
