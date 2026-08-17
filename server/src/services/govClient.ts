import {
  creditProviderResponseSchema,
  identityProviderResponseSchema,
} from '@carz/shared';
import type {
  BreakerState,
  CreditCheckResult,
  IdentityCheckResult,
  ProviderName,
} from '@carz/shared';
import { config } from '../config.js';
import { CircuitBreaker, CircuitOpenError } from '../lib/circuitBreaker.js';
import { DeadlineExceededError, TimeoutError, withRetry } from '../lib/retry.js';
import { logger } from '../lib/logger.js';

export type UpstreamErrorKind =
  | 'timeout'
  | 'network'
  | 'http_4xx'
  | 'http_429'
  | 'http_5xx'
  | 'schema'
  | 'circuit_open';

export class UpstreamError extends Error {
  readonly kind: UpstreamErrorKind;
  readonly httpStatus: number | null;

  constructor(kind: UpstreamErrorKind, message: string, httpStatus: number | null = null) {
    super(message);
    this.name = 'UpstreamError';
    this.kind = kind;
    this.httpStatus = httpStatus;
  }
}

export function isRetryableUpstreamError(error: unknown): boolean {
  if (error instanceof TimeoutError) return true;
  if (error instanceof CircuitOpenError) return false;
  if (error instanceof UpstreamError) {
    return error.kind === 'timeout' || error.kind === 'network' || error.kind === 'http_5xx' || error.kind === 'http_429';
  }
  return error instanceof TypeError;
}

export interface AttemptRecorder {
  (attempt: {
    provider: ProviderName;
    attemptNumber: number;
    outcome: string;
    httpStatus: number | null;
    errorClass: string | null;
    latencyMs: number;
  }): void;
}

export interface CallContext {
  correlationId: string;
  recordAttempt: AttemptRecorder;
}

const breakers: Record<ProviderName, CircuitBreaker> = {
  identity: new CircuitBreaker({
    name: 'identity',
    failureThreshold: config.GOV_BREAKER_FAILURE_THRESHOLD,
    openDurationMs: config.GOV_BREAKER_OPEN_MS,
  }),
  credit: new CircuitBreaker({
    name: 'credit',
    failureThreshold: config.GOV_BREAKER_FAILURE_THRESHOLD,
    openDurationMs: config.GOV_BREAKER_OPEN_MS,
  }),
};

export function breakerStates(): Record<ProviderName, BreakerState> {
  return {
    identity: breakers.identity.currentState(),
    credit: breakers.credit.currentState(),
  };
}

export function resetBreakers(): void {
  breakers.identity.reset();
  breakers.credit.reset();
}

async function postJson(
  path: string,
  body: unknown,
  signal: AbortSignal,
  correlationId: string,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${config.GOV_API_BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-correlation-id': correlationId,
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw new TimeoutError();
    throw new UpstreamError('network', `Network failure calling ${path}: ${(error as Error).message}`);
  }

  if (!response.ok) {
    const kind: UpstreamErrorKind =
      response.status === 429 ? 'http_429' : response.status >= 500 ? 'http_5xx' : 'http_4xx';
    await response.text().catch(() => undefined);
    throw new UpstreamError(kind, `${path} returned HTTP ${response.status}`, response.status);
  }

  try {
    return await response.json();
  } catch {
    throw new UpstreamError('schema', `${path} returned a body that is not JSON`, response.status);
  }
}

async function callProvider<T>(
  provider: ProviderName,
  path: string,
  body: unknown,
  validate: (payload: unknown) => T,
  ctx: CallContext,
): Promise<T> {
  return breakers[provider].execute(() =>
    withRetry(
      async (signal, attemptNumber) => {
        const payload = await postJson(path, body, signal, ctx.correlationId);
        try {
          return validate(payload);
        } catch (error) {
          throw new UpstreamError(
            'schema',
            `${path} response failed validation on attempt ${attemptNumber}: ${(error as Error).message}`,
            200,
          );
        }
      },
      {
        maxRetries: config.GOV_MAX_RETRIES,
        perAttemptTimeoutMs: config.GOV_TIMEOUT_MS,
        totalDeadlineMs: config.GOV_TOTAL_DEADLINE_MS,
        shouldRetry: isRetryableUpstreamError,
        onAttempt: ({ attemptNumber, latencyMs, error }) => {
          ctx.recordAttempt({
            provider,
            attemptNumber,
            outcome: error ? 'error' : 'success',
            httpStatus: error instanceof UpstreamError ? error.httpStatus : null,
            errorClass: error ? classify(error) : null,
            latencyMs,
          });
        },
      },
    ),
  );
}

function classify(error: unknown): string {
  if (error instanceof UpstreamError) return error.kind;
  if (error instanceof TimeoutError) return 'timeout';
  if (error instanceof CircuitOpenError) return 'circuit_open';
  if (error instanceof DeadlineExceededError) return 'deadline_exceeded';
  return (error as Error)?.name ?? 'unknown';
}

function describeFailure(error: unknown): string {
  if (error instanceof CircuitOpenError) {
    return 'Provider is in a known outage; the call was not attempted.';
  }
  if (error instanceof DeadlineExceededError) {
    return `Provider did not respond within the ${config.GOV_TOTAL_DEADLINE_MS}ms budget after ${error.attempts} attempt(s).`;
  }
  if (error instanceof TimeoutError) {
    return `Provider did not respond within ${config.GOV_TIMEOUT_MS}ms.`;
  }
  if (error instanceof UpstreamError) {
    switch (error.kind) {
      case 'schema':
        return 'Provider returned a response that did not match the agreed format.';
      case 'http_5xx':
        return `Provider returned an error (HTTP ${error.httpStatus}).`;
      case 'http_429':
        return 'Provider rate-limited the request.';
      case 'http_4xx':
        return `Provider rejected the request (HTTP ${error.httpStatus}).`;
      default:
        return 'Provider could not be reached.';
    }
  }
  return 'Provider could not be reached.';
}

export async function checkIdentity(
  params: { nationalId: string; fullName: string; dateOfBirth: string },
  ctx: CallContext,
): Promise<IdentityCheckResult> {
  try {
    const result = await callProvider(
      'identity',
      '/identity/verify',
      params,
      (payload) => identityProviderResponseSchema.parse(payload),
      ctx,
    );

    return {
      outcome: result.status,
      nameMatchScore: result.nameMatchScore,
      dobMatch: result.dobMatch,
      idExpiryDate: result.idExpiryDate,
      failureReason: null,
    };
  } catch (error) {
    logger.warn('Identity verification unavailable', {
      correlationId: ctx.correlationId,
      errorClass: classify(error),
    });
    return {
      outcome: 'unavailable',
      nameMatchScore: null,
      dobMatch: null,
      idExpiryDate: null,
      failureReason: describeFailure(error),
    };
  }
}

export async function checkCredit(
  params: { nationalId: string; declaredMonthlyIncomeSar?: number },
  ctx: CallContext,
): Promise<CreditCheckResult> {
  try {
    const result = await callProvider(
      'credit',
      '/credit/check',
      params,
      (payload) => creditProviderResponseSchema.parse(payload),
      ctx,
    );

    const outcome =
      result.bureauStatus === 'no_record'
        ? 'not_verified'
        : result.bureauStatus === 'thin_file'
          ? 'ambiguous'
          : 'verified';

    return {
      outcome,
      creditScore: result.creditScore,
      monthlyIncomeSar: result.monthlyIncomeSar,
      existingMonthlyObligationsSar: result.existingMonthlyObligationsSar,
      failureReason: null,
    };
  } catch (error) {
    logger.warn('Credit check unavailable', {
      correlationId: ctx.correlationId,
      errorClass: classify(error),
    });
    return {
      outcome: 'unavailable',
      creditScore: null,
      monthlyIncomeSar: null,
      existingMonthlyObligationsSar: null,
      failureReason: describeFailure(error),
    };
  }
}

export const __testing = { classify, describeFailure };
