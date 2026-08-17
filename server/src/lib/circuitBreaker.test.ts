import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CircuitBreaker, CircuitOpenError } from './circuitBreaker.js';

const OPEN_MS = 5_000;

function makeBreaker() {
  return new CircuitBreaker({ name: 'identity', failureThreshold: 3, openDurationMs: OPEN_MS });
}

const fail = () => Promise.reject(new Error('upstream down'));
const succeed = () => Promise.resolve('ok');

async function drive(breaker: CircuitBreaker, times: number, operation: () => Promise<unknown>) {
  for (let i = 0; i < times; i++) {
    await breaker.execute(operation).catch(() => undefined);
  }
}

describe('CircuitBreaker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts closed and passes calls straight through', async () => {
    const breaker = makeBreaker();

    await expect(breaker.execute(succeed)).resolves.toBe('ok');
    expect(breaker.currentState()).toBe('closed');
  });

  it('stays closed while failures are below the threshold', async () => {
    const breaker = makeBreaker();

    await drive(breaker, 2, fail);

    expect(breaker.currentState()).toBe('closed');
  });

  it('opens once consecutive failures reach the threshold', async () => {
    const breaker = makeBreaker();

    await drive(breaker, 3, fail);

    expect(breaker.currentState()).toBe('open');
  });

  it('resets the failure count on any success', async () => {
    const breaker = makeBreaker();

    await drive(breaker, 2, fail);
    await breaker.execute(succeed);
    await drive(breaker, 2, fail);

    expect(breaker.currentState()).toBe('closed');
  });

  it('fails fast while open, without touching the upstream', async () => {
    const breaker = makeBreaker();
    await drive(breaker, 3, fail);

    const operation = vi.fn().mockResolvedValue('ok');
    await expect(breaker.execute(operation)).rejects.toBeInstanceOf(CircuitOpenError);

    expect(operation).not.toHaveBeenCalled();
  });

  it('moves to half-open once the cooldown elapses', async () => {
    const breaker = makeBreaker();
    await drive(breaker, 3, fail);

    vi.advanceTimersByTime(OPEN_MS);

    expect(breaker.currentState()).toBe('half_open');
  });

  it('closes again when the half-open probe succeeds', async () => {
    const breaker = makeBreaker();
    await drive(breaker, 3, fail);
    vi.advanceTimersByTime(OPEN_MS);

    await expect(breaker.execute(succeed)).resolves.toBe('ok');
    expect(breaker.currentState()).toBe('closed');
  });

  it('reopens for a full cooldown when the probe fails', async () => {
    const breaker = makeBreaker();
    await drive(breaker, 3, fail);
    vi.advanceTimersByTime(OPEN_MS);

    await breaker.execute(fail).catch(() => undefined);

    expect(breaker.currentState()).toBe('open');
    vi.advanceTimersByTime(OPEN_MS - 1);
    expect(breaker.currentState()).toBe('open');
  });

  it('lets exactly one probe through while half-open', async () => {
    const breaker = makeBreaker();
    await drive(breaker, 3, fail);
    vi.advanceTimersByTime(OPEN_MS);

    let release: (value: string) => void = () => undefined;
    const slowProbe = () => new Promise<string>((resolve) => (release = resolve));

    const probe = breaker.execute(slowProbe);
    await expect(breaker.execute(succeed)).rejects.toBeInstanceOf(CircuitOpenError);

    release('ok');
    await expect(probe).resolves.toBe('ok');
    expect(breaker.currentState()).toBe('closed');
  });

  it('reports how long a caller should wait before retrying', async () => {
    const breaker = makeBreaker();
    await drive(breaker, 3, fail);

    const error = await breaker.execute(succeed).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(CircuitOpenError);
    expect((error as CircuitOpenError).retryAfterMs).toBeLessThanOrEqual(OPEN_MS);
    expect((error as CircuitOpenError).retryAfterMs).toBeGreaterThan(0);
  });
});
