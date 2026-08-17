import type {
  CreditCheckResult,
  Decision,
  IdentityCheckResult,
} from '@carz/shared';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import {
  findApplicationById,
  findDecisionByApplication,
  loadNationalIdForVerification,
  saveDecision,
  updateApplicationStatus,
} from '../repo/applications.js';
import { findLeaseOption } from '../repo/cars.js';
import {
  claimVerification,
  completeVerification,
  recordAttempt,
} from '../repo/verifications.js';
import { checkCredit, checkIdentity, type CallContext } from './govClient.js';
import { decide, toDecisionPayload } from './decision.js';

export interface StartResult {
  verificationId: string;
  correlationId: string;
}

export async function startVerification(applicationId: string): Promise<StartResult> {
  const application = await findApplicationById(applicationId);
  if (!application) throw new AppError('NOT_FOUND');

  const existingDecision = await findDecisionByApplication(applicationId);
  if (existingDecision) throw new AppError('VERIFICATION_ALREADY_DECIDED');

  const { id: verificationId, correlationId } = await claimVerification(applicationId);

  await updateApplicationStatus(applicationId, 'verifying');

  void runVerification(applicationId, verificationId, correlationId).catch((error) => {
    logger.error('Verification run failed unexpectedly', {
      applicationId,
      verificationId,
      error: error as Error,
    });
    void completeVerification(verificationId, 'failed', null, null).catch(() => undefined);
    void updateApplicationStatus(applicationId, 'failed').catch(() => undefined);
  });

  return { verificationId, correlationId };
}

async function runVerification(
  applicationId: string,
  verificationId: string,
  correlationId: string,
): Promise<void> {
  const log = logger.child({ applicationId, verificationId, correlationId });
  const startedAt = Date.now();

  const application = await findApplicationById(applicationId);
  const nationalId = await loadNationalIdForVerification(applicationId);
  if (!application || !nationalId) {
    log.error('Application disappeared mid-verification');
    await completeVerification(verificationId, 'failed', null, null);
    await updateApplicationStatus(applicationId, 'failed');
    return;
  }

  const ctx: CallContext = {
    correlationId,
    recordAttempt: (attempt) => {
      void recordAttempt(verificationId, attempt);
    },
  };

  const [identity, credit]: [IdentityCheckResult, CreditCheckResult] = await Promise.all([
    checkIdentity(
      {
        nationalId,
        fullName: application.fullName,
        dateOfBirth: application.dateOfBirth,
      },
      ctx,
    ),
    checkCredit(
      {
        nationalId,
        declaredMonthlyIncomeSar: application.declaredMonthlyIncomeSar,
      },
      ctx,
    ),
  ]);

  await completeVerification(verificationId, 'completed', identity, credit);

  const leaseOption = await findLeaseOption(application.leaseOptionId);
  if (!leaseOption) {
    log.error('Lease option missing for application');
    await updateApplicationStatus(applicationId, 'failed');
    return;
  }

  const result = decide(
    {
      applicant: {
        dateOfBirth: application.dateOfBirth,
        employmentStatus: application.employmentStatus,
        declaredMonthlyIncomeSar: application.declaredMonthlyIncomeSar,
      },
      lease: {
        termMonths: leaseOption.termMonths,
        monthlyPaymentSar: leaseOption.monthlyPaymentSar,
      },
      identity,
      credit,
    },
    new Date(),
  );

  await saveDecision(applicationId, verificationId, toDecisionPayload(result));
  await updateApplicationStatus(applicationId, 'decided');

  log.info('Verification complete', {
    outcome: result.outcome,
    identityOutcome: identity.outcome,
    creditOutcome: credit.outcome,
    degradedSources: result.degradedSources,
    reasonCodes: result.reasons.map((r) => r.code),
    durationMs: Date.now() - startedAt,
  });
}

export interface SensitiveDecisionFacts {
  debtToIncomeRatio: number | null;
  verifiedMonthlyIncomeSar: number | null;
  creditScore: number | null;
  existingMonthlyObligationsSar: number | null;
}

export function sensitiveFactsFrom(
  identity: IdentityCheckResult | null,
  credit: CreditCheckResult | null,
  lease: { monthlyPaymentSar: number } | null,
): SensitiveDecisionFacts {
  const income = credit?.monthlyIncomeSar ?? null;
  const obligations = credit?.existingMonthlyObligationsSar ?? 0;
  const dti =
    income && income > 0 && lease
      ? Math.round(((obligations + lease.monthlyPaymentSar) / income) * 1000) / 1000
      : null;

  return {
    debtToIncomeRatio: dti,
    verifiedMonthlyIncomeSar: income,
    creditScore: credit?.creditScore ?? null,
    existingMonthlyObligationsSar: credit?.existingMonthlyObligationsSar ?? null,
  };
}

export type { Decision };
