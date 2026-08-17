export class TimeoutError extends Error {
  constructor(message = 'Operation timed out') {
    super(message);
    this.name = 'TimeoutError';
  }
}

export class DeadlineExceededError extends Error {
  readonly attempts: number;
  readonly lastError: unknown;

  constructor(attempts: number, lastError: unknown) {
    super(`Total deadline exceeded after ${attempts} attempt(s)`);
    this.name = 'DeadlineExceededError';
    this.attempts = attempts;
    this.lastError = lastError;
  }
}

export interface AttemptInfo {
  attemptNumber: number;
  latencyMs: number;
  error: unknown | null;
  willRetry: boolean;
}

export interface RetryOptions {
  maxRetries: number;
  perAttemptTimeoutMs: number;
  totalDeadlineMs: number;
  baseBackoffMs?: number;
  jitter?: () => number;
  shouldRetry: (error: unknown) => boolean;
  onAttempt?: (info: AttemptInfo) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffDelay(attemptNumber: number, base: number, jitter: () => number): number {
  const exponential = base * 2 ** (attemptNumber - 1);
  return Math.round(exponential * jitter());
}

export async function withRetry<T>(
  operation: (signal: AbortSignal, attemptNumber: number) => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  const {
    maxRetries,
    perAttemptTimeoutMs,
    totalDeadlineMs,
    baseBackoffMs = 200,
    jitter = Math.random,
    shouldRetry,
    onAttempt,
  } = options;

  const startedAt = Date.now();
  const deadlineAt = startedAt + totalDeadlineMs;
  let lastError: unknown = null;

  for (let attemptNumber = 1; attemptNumber <= maxRetries + 1; attemptNumber++) {
    const remaining = deadlineAt - Date.now();
    if (remaining <= 0) throw new DeadlineExceededError(attemptNumber - 1, lastError);

    const attemptTimeout = Math.min(perAttemptTimeoutMs, remaining);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new TimeoutError()), attemptTimeout);
    const attemptStartedAt = Date.now();

    try {
      const result = await operation(controller.signal, attemptNumber);
      onAttempt?.({
        attemptNumber,
        latencyMs: Date.now() - attemptStartedAt,
        error: null,
        willRetry: false,
      });
      return result;
    } catch (error) {
      const normalised = controller.signal.aborted ? new TimeoutError() : error;
      lastError = normalised;

      const attemptsLeft = attemptNumber <= maxRetries;
      const retryable = shouldRetry(normalised);
      const timeLeft = deadlineAt - Date.now() > 0;
      const willRetry = attemptsLeft && retryable && timeLeft;

      onAttempt?.({
        attemptNumber,
        latencyMs: Date.now() - attemptStartedAt,
        error: normalised,
        willRetry,
      });

      if (!willRetry) {
        if (!retryable) throw normalised;
        throw new DeadlineExceededError(attemptNumber, normalised);
      }

      const delay = backoffDelay(attemptNumber, baseBackoffMs, jitter);
      const budgetForSleep = deadlineAt - Date.now();
      if (delay >= budgetForSleep) throw new DeadlineExceededError(attemptNumber, normalised);
      await sleep(delay);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new DeadlineExceededError(maxRetries + 1, lastError);
}
