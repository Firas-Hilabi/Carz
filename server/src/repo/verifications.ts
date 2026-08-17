import { randomUUID } from 'node:crypto';
import type {
  CreditCheckResult,
  IdentityCheckResult,
  ProviderName,
  VerificationAttemptLog,
  VerificationSummary,
  VerificationStatus,
} from '@carz/shared';
import { execute, query, type RowDataPacket } from '../db/pool.js';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

interface VerificationRow extends RowDataPacket {
  id: string;
  application_id: string;
  status: VerificationStatus;
  correlation_id: string;
  identity_outcome: string | null;
  identity_payload: unknown;
  credit_outcome: string | null;
  credit_payload: unknown;
  started_at: Date;
  completed_at: Date | null;
}

interface AttemptRow extends RowDataPacket {
  provider: ProviderName;
  attempt_number: number;
  outcome: string;
  http_status: number | null;
  error_class: string | null;
  latency_ms: number;
  created_at: Date;
}

function parseJson<T>(value: unknown): T | null {
  if (value == null) return null;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return value as T;
}

export async function claimVerification(
  applicationId: string,
): Promise<{ id: string; correlationId: string }> {
  const id = randomUUID();
  const correlationId = randomUUID();

  try {
    await execute(
      `INSERT INTO verifications (id, application_id, status, correlation_id)
       VALUES (?, ?, 'in_progress', ?)`,
      [id, applicationId, correlationId],
    );
    return { id, correlationId };
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
      throw new AppError('VERIFICATION_IN_PROGRESS', {
        internal: `Application ${applicationId} already has a live verification`,
      });
    }
    throw error;
  }
}

export async function recordAttempt(
  verificationId: string,
  attempt: {
    provider: ProviderName;
    attemptNumber: number;
    outcome: string;
    httpStatus: number | null;
    errorClass: string | null;
    latencyMs: number;
  },
): Promise<void> {
  try {
    await execute(
      `INSERT INTO verification_attempts
         (verification_id, provider, attempt_number, outcome, http_status, error_class, latency_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        verificationId,
        attempt.provider,
        attempt.attemptNumber,
        attempt.outcome,
        attempt.httpStatus,
        attempt.errorClass,
        Math.round(attempt.latencyMs),
      ],
    );
  } catch (error) {
    logger.error('Failed to persist verification attempt', {
      verificationId,
      provider: attempt.provider,
      error: error as Error,
    });
  }
}

export async function completeVerification(
  verificationId: string,
  status: VerificationStatus,
  identity: IdentityCheckResult | null,
  credit: CreditCheckResult | null,
): Promise<void> {
  await execute(
    `UPDATE verifications
        SET status = ?, identity_outcome = ?, identity_payload = ?,
            credit_outcome = ?, credit_payload = ?, completed_at = CURRENT_TIMESTAMP(3)
      WHERE id = ?`,
    [
      status,
      identity?.outcome ?? null,
      identity ? JSON.stringify(identity) : null,
      credit?.outcome ?? null,
      credit ? JSON.stringify(credit) : null,
      verificationId,
    ],
  );
}

export async function findLatestVerification(
  applicationId: string,
): Promise<VerificationSummary | null> {
  const rows = await query<VerificationRow[]>(
    'SELECT * FROM verifications WHERE application_id = ? ORDER BY started_at DESC LIMIT 1',
    [applicationId],
  );
  const row = rows[0];
  if (!row) return null;

  const attempts = await query<AttemptRow[]>(
    `SELECT provider, attempt_number, outcome, http_status, error_class, latency_ms, created_at
       FROM verification_attempts
      WHERE verification_id = ?
      ORDER BY created_at ASC, id ASC`,
    [row.id],
  );

  return {
    id: row.id,
    status: row.status,
    correlationId: row.correlation_id,
    identity: parseJson<IdentityCheckResult>(row.identity_payload),
    credit: parseJson<CreditCheckResult>(row.credit_payload),
    startedAt: row.started_at.toISOString(),
    completedAt: row.completed_at?.toISOString() ?? null,
    attempts: attempts.map(
      (a): VerificationAttemptLog => ({
        provider: a.provider,
        attemptNumber: a.attempt_number,
        outcome: a.outcome,
        httpStatus: a.http_status,
        errorClass: a.error_class,
        latencyMs: a.latency_ms,
        createdAt: a.created_at.toISOString(),
      }),
    ),
  };
}

export async function reapStaleVerifications(olderThanMinutes = 10): Promise<number> {
  const result = await execute(
    `UPDATE verifications
        SET status = 'failed', completed_at = CURRENT_TIMESTAMP(3)
      WHERE status = 'in_progress'
        AND started_at < (NOW(3) - INTERVAL ? MINUTE)`,
    [olderThanMinutes],
  );

  if (result.affectedRows > 0) {
    logger.warn('Reaped verifications orphaned by a restart', {
      count: result.affectedRows,
    });
  }
  return result.affectedRows;
}
