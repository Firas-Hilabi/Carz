export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'DB_UNAVAILABLE'
  | 'SEALED_PAYLOAD_INVALID'
  | 'SEALED_PAYLOAD_REPLAY'
  | 'SEALED_PAYLOAD_REQUIRED'
  | 'SESSION_KEY_UNKNOWN'
  | 'VERIFICATION_IN_PROGRESS'
  | 'VERIFICATION_ALREADY_DECIDED'
  | 'GOV_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

interface ErrorSpec {
  status: number;
  retryable: boolean;
  message: string;
}

export const ERROR_CATALOGUE: Record<ErrorCode, ErrorSpec> = {
  VALIDATION_FAILED: {
    status: 400,
    retryable: false,
    message: 'Some of the details provided are not valid.',
  },
  NOT_FOUND: {
    status: 404,
    retryable: false,
    message: 'That record could not be found.',
  },
  DB_UNAVAILABLE: {
    status: 503,
    retryable: true,
    message:
      'We are temporarily unable to process applications. Nothing you entered has been lost — please try again in a few minutes.',
  },
  SEALED_PAYLOAD_INVALID: {
    status: 400,
    retryable: false,
    message: 'We could not process that request. Please refresh the page and try again.',
  },
  SEALED_PAYLOAD_REPLAY: {
    status: 409,
    retryable: false,
    message: 'This request has already been submitted.',
  },
  SEALED_PAYLOAD_REQUIRED: {
    status: 400,
    retryable: false,
    message: 'We could not process that request. Please refresh the page and try again.',
  },
  SESSION_KEY_UNKNOWN: {
    status: 400,
    retryable: false,
    message: 'Your session has expired. Please reload the page and try again.',
  },
  VERIFICATION_IN_PROGRESS: {
    status: 409,
    retryable: true,
    message: 'Verification is already running for this application.',
  },
  VERIFICATION_ALREADY_DECIDED: {
    status: 409,
    retryable: false,
    message: 'This application has already been decided.',
  },
  GOV_UNAVAILABLE: {
    status: 502,
    retryable: true,
    message: 'We could not complete a required check. Please try again shortly.',
  },
  RATE_LIMITED: {
    status: 429,
    retryable: true,
    message: 'Too many requests. Please slow down and try again shortly.',
  },
  INTERNAL_ERROR: {
    status: 500,
    retryable: true,
    message: 'Something went wrong on our side.',
  },
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly details?: unknown;
  readonly internal?: string;

  constructor(
    code: ErrorCode,
    options: { details?: unknown; internal?: string; message?: string } = {},
  ) {
    const spec = ERROR_CATALOGUE[code];
    super(options.message ?? spec.message);
    this.name = 'AppError';
    this.code = code;
    this.status = spec.status;
    this.retryable = spec.retryable;
    this.details = options.details;
    this.internal = options.internal;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

const CONNECTION_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EPIPE',
  'ECONNRESET',
  'PROTOCOL_CONNECTION_LOST',
  'ER_CON_COUNT_ERROR',
  'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
]);

export function isDatabaseConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && CONNECTION_ERROR_CODES.has(code);
}
