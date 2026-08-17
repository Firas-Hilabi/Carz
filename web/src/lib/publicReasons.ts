import type { DecisionReason, ReasonSeverity } from '@carz/shared';

type PublicCategory =
  | 'identity'
  | 'document'
  | 'eligibility'
  | 'criteria'
  | 'unavailable'
  | 'passed';

const CODE_CATEGORY: Record<string, PublicCategory> = {
  IDENTITY_NOT_VERIFIED: 'identity',
  IDENTITY_NAME_MISMATCH: 'identity',
  IDENTITY_AMBIGUOUS: 'identity',
  IDENTITY_NAME_PARTIAL_MATCH: 'identity',
  IDENTITY_DOB_MISMATCH: 'identity',

  ID_EXPIRED: 'document',
  ID_EXPIRES_BEFORE_LEASE_END: 'document',

  APPLICANT_UNDER_MIN_AGE: 'eligibility',
  APPLICANT_OVER_MAX_AGE_AT_TERM: 'eligibility',

  CREDIT_BELOW_THRESHOLD: 'criteria',
  CREDIT_BORDERLINE: 'criteria',
  CREDIT_NO_RECORD: 'criteria',
  CREDIT_THIN_FILE: 'criteria',
  AFFORDABILITY_DTI_TOO_HIGH: 'criteria',
  AFFORDABILITY_BORDERLINE: 'criteria',
  INCOME_UNVERIFIED: 'criteria',
  INCOME_DECLARATION_MISMATCH: 'criteria',
  EMPLOYMENT_NEEDS_REVIEW: 'criteria',

  IDENTITY_UNAVAILABLE: 'unavailable',
  CREDIT_UNAVAILABLE: 'unavailable',

  ALL_CHECKS_PASSED: 'passed',
};

const SEVERITY_RANK: Record<ReasonSeverity, number> = { info: 0, warning: 1, blocking: 2 };

export interface PublicReason {
  category: PublicCategory;
  severity: ReasonSeverity;
  messageKey: string;
}

export function publicReasons(reasons: DecisionReason[]): PublicReason[] {
  const bySeverity = new Map<PublicCategory, ReasonSeverity>();

  for (const reason of reasons) {
    const category = CODE_CATEGORY[reason.code] ?? 'criteria';
    const current = bySeverity.get(category);
    if (!current || SEVERITY_RANK[reason.severity] > SEVERITY_RANK[current]) {
      bySeverity.set(category, reason.severity);
    }
  }

  const order: PublicCategory[] = [
    'identity',
    'document',
    'eligibility',
    'criteria',
    'unavailable',
    'passed',
  ];

  return order
    .filter((category) => bySeverity.has(category))
    .map((category) => {
      const severity = bySeverity.get(category)!;
      return {
        category,
        severity,
        messageKey: `publicReason.${category}.${severity === 'blocking' ? 'blocking' : severity === 'warning' ? 'warning' : 'info'}`,
      };
    });
}
