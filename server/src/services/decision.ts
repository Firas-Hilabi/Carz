import type {
  CreditCheckResult,
  Decision,
  DecisionOutcome,
  DecisionReason,
  EmploymentStatus,
  IdentityCheckResult,
  ProviderName,
} from '@carz/shared';

export const POLICY_VERSION = '2026.08.1';

export const POLICY = {
  minAgeYears: 21,
  maxAgeAtLeaseEndYears: 70,

  creditAutoDecline: 600,
  creditAutoApprove: 650,

  nameMatchAutoApprove: 0.9,
  nameMatchFloor: 0.7,

  dtiAutoApprove: 0.4,
  dtiAutoDecline: 0.5,

  incomeDeclarationTolerance: 0.4,

  idValidityBufferDays: 0,
} as const;

export interface DecisionInput {
  applicant: {
    dateOfBirth: string;
    employmentStatus: EmploymentStatus;
    declaredMonthlyIncomeSar: number;
  };
  lease: {
    termMonths: number;
    monthlyPaymentSar: number;
  };
  identity: IdentityCheckResult;
  credit: CreditCheckResult;
}

export interface DecisionResult {
  outcome: DecisionOutcome;
  reasons: DecisionReason[];
  degradedSources: ProviderName[];
  policyVersion: string;
  computed: {
    ageYears: number | null;
    ageAtLeaseEndYears: number | null;
    verifiedMonthlyIncomeSar: number | null;
    debtToIncomeRatio: number | null;
  };
}

function parseIsoDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function yearsBetween(from: Date, to: Date): number {
  let years = to.getUTCFullYear() - from.getUTCFullYear();
  const monthDelta = to.getUTCMonth() - from.getUTCMonth();
  if (monthDelta < 0 || (monthDelta === 0 && to.getUTCDate() < from.getUTCDate())) {
    years -= 1;
  }
  return years;
}

function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

function reason(
  code: string,
  message: string,
  severity: DecisionReason['severity'],
): DecisionReason {
  return { code, message, severity };
}

export function decide(input: DecisionInput, now: Date): DecisionResult {
  const { applicant, lease, identity, credit } = input;

  const blocking: DecisionReason[] = [];
  const review: DecisionReason[] = [];
  const info: DecisionReason[] = [];
  const degradedSources: ProviderName[] = [];

  if (identity.outcome === 'unavailable') {
    degradedSources.push('identity');
    review.push(
      reason(
        'IDENTITY_UNAVAILABLE',
        identity.failureReason
          ? `We could not complete the identity check: ${identity.failureReason.toLowerCase()}`
          : 'We could not reach the identity verification service.',
        'warning',
      ),
    );
  }

  if (credit.outcome === 'unavailable') {
    degradedSources.push('credit');
    review.push(
      reason(
        'CREDIT_UNAVAILABLE',
        credit.failureReason
          ? `We could not complete the affordability check: ${credit.failureReason.toLowerCase()}`
          : 'We could not reach the credit bureau.',
        'warning',
      ),
    );
  }

  if (identity.outcome === 'not_verified') {
    blocking.push(
      reason(
        'IDENTITY_NOT_VERIFIED',
        'We could not match your details to the national identity register.',
        'blocking',
      ),
    );
  }

  if (identity.outcome === 'ambiguous') {
    review.push(
      reason(
        'IDENTITY_AMBIGUOUS',
        'Your identity details partially matched our records and need a manual check.',
        'warning',
      ),
    );
  }

  if (identity.outcome === 'verified' || identity.outcome === 'ambiguous') {
    const score = identity.nameMatchScore;

    if (score !== null && score < POLICY.nameMatchFloor) {
      blocking.push(
        reason(
          'IDENTITY_NAME_MISMATCH',
          'The name provided does not match the name on the identity record.',
          'blocking',
        ),
      );
    } else if (score !== null && score < POLICY.nameMatchAutoApprove) {
      review.push(
        reason(
          'IDENTITY_NAME_PARTIAL_MATCH',
          'The name provided is close to, but not identical to, our records.',
          'warning',
        ),
      );
    }

    if (identity.dobMatch === false) {
      review.push(
        reason(
          'IDENTITY_DOB_MISMATCH',
          'The date of birth provided does not match the identity record.',
          'warning',
        ),
      );
    }
  }

  const leaseEnd = addMonths(now, lease.termMonths);
  const expiry = parseIsoDate(identity.idExpiryDate);

  if (expiry) {
    if (expiry.getTime() <= now.getTime()) {
      blocking.push(
        reason('ID_EXPIRED', 'Your national ID has expired. Please renew it and reapply.', 'blocking'),
      );
    } else {
      const requiredValidTo = new Date(
        leaseEnd.getTime() + POLICY.idValidityBufferDays * 86_400_000,
      );
      if (expiry.getTime() < requiredValidTo.getTime()) {
        blocking.push(
          reason(
            'ID_EXPIRES_BEFORE_LEASE_END',
            'Your national ID expires before the end of the lease term. A shorter term may be available.',
            'blocking',
          ),
        );
      }
    }
  }

  const dob = parseIsoDate(applicant.dateOfBirth);
  const ageYears = dob ? yearsBetween(dob, now) : null;
  const ageAtLeaseEndYears = dob ? yearsBetween(dob, leaseEnd) : null;

  if (ageYears !== null && ageYears < POLICY.minAgeYears) {
    blocking.push(
      reason(
        'APPLICANT_UNDER_MIN_AGE',
        `Applicants must be at least ${POLICY.minAgeYears} years old.`,
        'blocking',
      ),
    );
  }

  if (ageAtLeaseEndYears !== null && ageAtLeaseEndYears > POLICY.maxAgeAtLeaseEndYears) {
    blocking.push(
      reason(
        'APPLICANT_OVER_MAX_AGE_AT_TERM',
        `Applicants must be no older than ${POLICY.maxAgeAtLeaseEndYears} at the end of the lease term.`,
        'blocking',
      ),
    );
  }

  if (credit.outcome === 'not_verified') {
    review.push(
      reason(
        'CREDIT_NO_RECORD',
        'We could not find a credit history for you, so your application needs a manual review.',
        'warning',
      ),
    );
  }

  if (credit.outcome === 'ambiguous') {
    review.push(
      reason(
        'CREDIT_THIN_FILE',
        'Your credit history is limited, so your application needs a manual review.',
        'warning',
      ),
    );
  }

  const score = credit.creditScore;
  if (score !== null) {
    if (score < POLICY.creditAutoDecline) {
      blocking.push(
        reason(
          'CREDIT_BELOW_THRESHOLD',
          `Your credit score is below our minimum of ${POLICY.creditAutoDecline}.`,
          'blocking',
        ),
      );
    } else if (score < POLICY.creditAutoApprove) {
      review.push(
        reason(
          'CREDIT_BORDERLINE',
          'Your credit score is close to our threshold, so a person will review it.',
          'warning',
        ),
      );
    }
  }

  const verifiedIncome = credit.monthlyIncomeSar;
  const obligations = credit.existingMonthlyObligationsSar ?? 0;
  let dti: number | null = null;

  if (verifiedIncome !== null && verifiedIncome > 0) {
    dti = (obligations + lease.monthlyPaymentSar) / verifiedIncome;

    if (dti > POLICY.dtiAutoDecline) {
      blocking.push(
        reason(
          'AFFORDABILITY_DTI_TOO_HIGH',
          'Your existing commitments plus this lease exceed what we can responsibly approve.',
          'blocking',
        ),
      );
    } else if (dti > POLICY.dtiAutoApprove) {
      review.push(
        reason(
          'AFFORDABILITY_BORDERLINE',
          'Your monthly commitments are close to our limit, so a person will review this.',
          'warning',
        ),
      );
    }

    const declared = applicant.declaredMonthlyIncomeSar;
    if (declared > 0) {
      const drift = Math.abs(declared - verifiedIncome) / verifiedIncome;
      if (drift > POLICY.incomeDeclarationTolerance) {
        review.push(
          reason(
            'INCOME_DECLARATION_MISMATCH',
            'The income you entered differs noticeably from the figure on record.',
            'warning',
          ),
        );
      }
    }
  } else if (credit.outcome !== 'unavailable') {
    review.push(
      reason(
        'INCOME_UNVERIFIED',
        'We could not verify your income, so your application needs a manual review.',
        'warning',
      ),
    );
  }

  if (applicant.employmentStatus === 'unemployed' || applicant.employmentStatus === 'student') {
    review.push(
      reason(
        'EMPLOYMENT_NEEDS_REVIEW',
        'Your employment status requires a manual affordability assessment.',
        'warning',
      ),
    );
  }

  let outcome: DecisionOutcome;
  if (blocking.length > 0) {
    outcome = 'rejected';
  } else if (review.length > 0) {
    outcome = 'needs_review';
  } else {
    outcome = 'approved';
    info.push(
      reason(
        'ALL_CHECKS_PASSED',
        'Your identity was confirmed and the lease fits comfortably within your commitments.',
        'info',
      ),
    );
  }

  return {
    outcome,
    reasons: [...blocking, ...review, ...info],
    degradedSources,
    policyVersion: POLICY_VERSION,
    computed: {
      ageYears,
      ageAtLeaseEndYears,
      verifiedMonthlyIncomeSar: verifiedIncome,
      debtToIncomeRatio: dti === null ? null : Math.round(dti * 1000) / 1000,
    },
  };
}

export function toDecisionPayload(
  result: DecisionResult,
): Omit<Decision, 'id' | 'decidedAt'> {
  return {
    outcome: result.outcome,
    reasons: result.reasons,
    degradedSources: result.degradedSources,
    policyVersion: result.policyVersion,
  };
}
