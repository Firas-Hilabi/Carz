import { describe, expect, it } from 'vitest';
import { __testing } from './logger.js';

const { redact } = __testing;

describe('log redaction', () => {
  it('masks a national ID regardless of how the key is spelled', () => {
    const result = redact({
      nationalId: '1023400015',
      national_id: '1023400015',
      NATIONALID: '1023400015',
      iqama: '2023400013',
    }) as Record<string, unknown>;

    expect(Object.values(result).every((v) => v === '[redacted]')).toBe(true);
  });

  it('masks sensitive fields nested inside objects and arrays', () => {
    const result = redact({
      request: {
        applicants: [{ fullName: 'Fine To Log', dateOfBirth: '1990-01-01' }],
      },
    }) as { request: { applicants: Array<Record<string, unknown>> } };

    expect(result.request.applicants[0]?.fullName).toBe('Fine To Log');
    expect(result.request.applicants[0]?.dateOfBirth).toBe('[redacted]');
  });

  it('masks the whole encryption envelope', () => {
    const result = redact({
      sealed: { keyId: 'k1', ciphertext: 'abc', encryptedKey: 'def' },
    }) as Record<string, unknown>;

    expect(result.sealed).toBe('[redacted]');
  });

  it('masks financial figures that identify a person indirectly', () => {
    const result = redact({
      creditScore: 720,
      monthlyIncomeSar: 25_000,
      email: 'someone@example.com',
      phone: '0512345678',
    }) as Record<string, unknown>;

    expect(Object.values(result).every((v) => v === '[redacted]')).toBe(true);
  });

  it('leaves operational fields readable — redaction that hides everything is useless', () => {
    const result = redact({
      applicationId: 'ffb2b0a4-0000-4000-8000-000000000000',
      correlationId: 'abc-123',
      outcome: 'needs_review',
      durationMs: 412,
      degradedSources: ['identity'],
    }) as Record<string, unknown>;

    expect(result).toEqual({
      applicationId: 'ffb2b0a4-0000-4000-8000-000000000000',
      correlationId: 'abc-123',
      outcome: 'needs_review',
      durationMs: 412,
      degradedSources: ['identity'],
    });
  });

  it('keeps an Error readable instead of flattening it to {}', () => {
    const result = redact({ error: new Error('boom') }) as { error: { message: string } };

    expect(result.error.message).toBe('boom');
  });

  it('truncates rather than recursing forever on a cyclic structure', () => {
    const cyclic: Record<string, unknown> = { name: 'root' };
    cyclic.self = cyclic;

    expect(() => redact(cyclic)).not.toThrow();
  });
});
