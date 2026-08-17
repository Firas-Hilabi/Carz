import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeadlineExceededError, TimeoutError, withRetry } from './retry.js';

function hang(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted by signal')));
  });
}

async function settle<T>(
  promise: Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  const outcome = promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  await vi.runAllTimersAsync();
  return outcome;
}

class Retryable extends Error {}
class NotRetryable extends Error {}

const shouldRetry = (error: unknown) => error instanceof Retryable || error instanceof TimeoutError;

const baseOptions = {
  maxRetries: 2,
  perAttemptTimeoutMs: 1_000,
  totalDeadlineMs: 10_000,
  baseBackoffMs: 100,
  jitter: () => 1,
  shouldRetry,
};

describe('withRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns immediately when the first attempt succeeds', async () => {
    const operation = vi.fn().mockResolvedValue('ok');

    const result = await settle(withRetry(operation, baseOptions));

    expect(result).toEqual({ ok: true, value: 'ok' });
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('retries a retryable failure and returns the eventual success', async () => {
    const operation = vi
      .fn()
      .mockRejectedValueOnce(new Retryable('blip'))
      .mockRejectedValueOnce(new Retryable('blip'))
      .mockResolvedValue('recovered');

    const result = await settle(withRetry(operation, baseOptions));

    expect(result).toEqual({ ok: true, value: 'recovered' });
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('never retries a non-retryable failure, and rethrows it unchanged', async () => {
    const error = new NotRetryable('bad request');
    const operation = vi.fn().mockRejectedValue(error);

    const result = await settle(withRetry(operation, baseOptions));

    expect(result).toEqual({ ok: false, error });
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('stops after maxRetries and reports the deadline error', async () => {
    const operation = vi.fn().mockRejectedValue(new Retryable('always'));

    const result = await settle(withRetry(operation, baseOptions));

    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toBeInstanceOf(DeadlineExceededError);
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('follows an exponential backoff schedule between attempts', async () => {
    const attemptTimes: number[] = [];
    const operation = vi.fn().mockImplementation(() => {
      attemptTimes.push(Date.now());
      return Promise.reject(new Retryable('always'));
    });

    await settle(withRetry(operation, baseOptions));

    const first = attemptTimes[0] ?? 0;
    expect(attemptTimes[1]! - first).toBe(100);
    expect(attemptTimes[2]! - attemptTimes[1]!).toBe(200);
  });

  it('aborts an attempt that exceeds the per-attempt timeout', async () => {
    const operation = vi.fn().mockImplementation((signal: AbortSignal) => hang(signal));

    const result = await settle(
      withRetry(operation, { ...baseOptions, perAttemptTimeoutMs: 500 }),
    );

    expect(result.ok === false && result.error).toBeInstanceOf(DeadlineExceededError);
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('honours the total deadline rather than spending the full retry budget', async () => {
    const operation = vi.fn().mockImplementation((signal: AbortSignal) => hang(signal));
    const startedAt = Date.now();

    const result = await settle(
      withRetry(operation, {
        ...baseOptions,
        perAttemptTimeoutMs: 1_000,
        totalDeadlineMs: 2_000,
      }),
    );

    expect(result.ok === false && result.error).toBeInstanceOf(DeadlineExceededError);
    expect(Date.now() - startedAt).toBeLessThanOrEqual(2_000);
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('caps the final attempt at the remaining deadline, not the per-attempt timeout', async () => {
    const operation = vi.fn().mockImplementation((signal: AbortSignal) => hang(signal));
    const startedAt = Date.now();

    const result = await settle(
      withRetry(operation, {
        ...baseOptions,
        maxRetries: 5,
        perAttemptTimeoutMs: 1_000,
        totalDeadlineMs: 1_500,
      }),
    );

    expect(result.ok === false && result.error).toBeInstanceOf(DeadlineExceededError);
    expect(Date.now() - startedAt).toBeLessThanOrEqual(1_500);
  });

  it('reports every attempt, including whether another was coming', async () => {
    const attempts: Array<{ attemptNumber: number; willRetry: boolean; failed: boolean }> = [];
    const operation = vi
      .fn()
      .mockRejectedValueOnce(new Retryable('blip'))
      .mockResolvedValue('ok');

    await settle(
      withRetry(operation, {
        ...baseOptions,
        onAttempt: ({ attemptNumber, willRetry, error }) =>
          attempts.push({ attemptNumber, willRetry, failed: error !== null }),
      }),
    );

    expect(attempts).toEqual([
      { attemptNumber: 1, willRetry: true, failed: true },
      { attemptNumber: 2, willRetry: false, failed: false },
    ]);
  });
});
