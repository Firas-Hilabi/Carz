import type { BreakerState } from '@carz/shared';

export class CircuitOpenError extends Error {
  readonly retryAfterMs: number;

  constructor(name: string, retryAfterMs: number) {
    super(`Circuit for "${name}" is open; not attempting the call`);
    this.name = 'CircuitOpenError';
    this.retryAfterMs = retryAfterMs;
  }
}

export interface CircuitBreakerOptions {
  name: string;
  failureThreshold: number;
  openDurationMs: number;
}

export class CircuitBreaker {
  private state: BreakerState = 'closed';
  private consecutiveFailures = 0;
  private openedAt = 0;
  private probeInFlight = false;

  constructor(private readonly options: CircuitBreakerOptions) {}

  get name(): string {
    return this.options.name;
  }

  currentState(): BreakerState {
    if (this.state === 'open' && Date.now() - this.openedAt >= this.options.openDurationMs) {
      this.state = 'half_open';
      this.probeInFlight = false;
    }
    return this.state;
  }

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    const state = this.currentState();

    if (state === 'open') {
      throw new CircuitOpenError(this.options.name, this.retryAfterMs());
    }

    if (state === 'half_open') {
      if (this.probeInFlight) {
        throw new CircuitOpenError(this.options.name, this.retryAfterMs());
      }
      this.probeInFlight = true;
    }

    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  private onSuccess(): void {
    this.state = 'closed';
    this.consecutiveFailures = 0;
    this.probeInFlight = false;
  }

  private onFailure(): void {
    this.probeInFlight = false;
    this.consecutiveFailures += 1;

    if (this.state === 'half_open' || this.consecutiveFailures >= this.options.failureThreshold) {
      this.state = 'open';
      this.openedAt = Date.now();
    }
  }

  private retryAfterMs(): number {
    return Math.max(0, this.options.openDurationMs - (Date.now() - this.openedAt));
  }

  reset(): void {
    this.state = 'closed';
    this.consecutiveFailures = 0;
    this.openedAt = 0;
    this.probeInFlight = false;
  }
}
