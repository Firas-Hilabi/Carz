import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorBody } from '@carz/shared';
import { AppError, isAppError, isDatabaseConnectionError } from '../lib/errors.js';
import { config } from '../config.js';
import { logger } from '../lib/logger.js';

export function notFoundHandler(_req: Request, res: Response): void {
  const body: ApiErrorBody = {
    error: { code: 'NOT_FOUND', message: 'No such endpoint.', retryable: false },
  };
  res.status(404).json(body);
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  const correlationId = req.get('x-correlation-id') ?? randomUUID();
  const normalised = normalise(error);

  const logContext = {
    correlationId,
    method: req.method,
    path: req.path,
    code: normalised.code,
    status: normalised.status,
    internal: normalised.internal,
  };

  if (normalised.status >= 500) {
    logger.error('Request failed', { ...logContext, error: error as Error });
  } else {
    logger.warn('Request rejected', logContext);
  }

  const body: ApiErrorBody = {
    error: {
      code: normalised.code,
      message: normalised.message,
      retryable: normalised.retryable,
      ...(normalised.details ? { details: normalised.details } : {}),
      correlationId,
    },
  };

  res.status(normalised.status).json(body);
}

function normalise(error: unknown): AppError & { details?: unknown } {
  if (isAppError(error)) return error;

  if (error instanceof ZodError) {
    return new AppError('VALIDATION_FAILED', {
      details: error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  if (isDatabaseConnectionError(error)) {
    return new AppError('DB_UNAVAILABLE', { internal: (error as Error).message });
  }

  if (error instanceof SyntaxError && 'body' in error) {
    return new AppError('VALIDATION_FAILED', {
      message: 'The request body is not valid JSON.',
      internal: error.message,
    });
  }

  return new AppError('INTERNAL_ERROR', {
    internal: config.isProduction ? (error as Error)?.message : String((error as Error)?.stack),
  });
}
