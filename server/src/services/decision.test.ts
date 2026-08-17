import { describe, expect, it } from 'vitest';
import type { CreditCheckResult, IdentityCheckResult } from '@carz/shared';
import { POLICY, decide, type DecisionInput } from './decision.js';

const NOW = new Date('2026-08-16T00:00:00Z');

function identity(overrides: Partial<IdentityCheckResult> = {}): IdentityCheckResult {
  return {
    outcome: 'verified',
    nameMatchScore: 0.98,
    dobMatch: true,
    idExpiryDate: '2031-01-01',
    failureReason: null,
    ...overrides,
  };
}

function credit(overrides: Partial<CreditCheckResult> = {}): CreditCheckResult {
  return {
    outcome: 'verified',
    creditScore: 720,
    monthlyIncomeSar: 25_000,
    existingMonthlyObligationsSar: 1_500,
    failureReason: null,
    ...overrides,
  };
}

function input(overrides: Partial<DecisionInput> = {}): DecisionInput {
  return {
    applicant: {
      dateOfBirth: '1990-01-01',
      employmentStatus: 'employed_private',
      declaredMonthlyIncomeSar: 25_000,
    },
    lease: { termMonths: 36, monthlyPaymentSar: 2_000 },
    identity: identity(),
    credit: credit(),
    ...overrides,
  };
}

const codes = (result: ReturnType<typeof decide>) => result.reasons.map((r) => r.code);

describe('decision engine — happy path', () => {
  it('approves when every check passes', () => {
    const result = decide(input(), NOW);

    expect(result.outcome).toBe('approved');
    expect(result.degradedSources).toEqual([]);
    expect(codes(result)).toContain('ALL_CHECKS_PASSED');
  });

  it('records the policy version so the decision stays explainable later', () => {
    expect(decide(input(), NOW).policyVersion).toMatch(/^\d{4}\.\d{2}\.\d+$/);
  });
});

describe('decision engine — identity', () => {
  it('rejects a definitive not_verified from the register', () => {
    const result = decide(input({ identity: identity({ outcome: 'not_verified' }) }), NOW);

    expect(result.outcome).toBe('rejected');
    expect(codes(result)).toContain('IDENTITY_NOT_VERIFIED');
  });

  it('routes an ambiguous identity to review rather than guessing', () => {
    const result = decide(input({ identity: identity({ outcome: 'ambiguous' }) }), NOW);

    expect(result.outcome).toBe('needs_review');
    expect(codes(result)).toContain('IDENTITY_AMBIGUOUS');
  });

  it('rejects a name score below the floor — that is a different person', () => {
    const result = decide(input({ identity: identity({ nameMatchScore: 0.69 }) }), NOW);

    expect(result.outcome).toBe('rejected');
    expect(codes(result)).toContain('IDENTITY_NAME_MISMATCH');
  });

  it.each([
    [POLICY.nameMatchFloor, 'needs_review'],
    [0.71, 'needs_review'],
    [0.89, 'needs_review'],
    [POLICY.nameMatchAutoApprove, 'approved'],
    [0.95, 'approved'],
  ])('name match %s resolves to %s', (score, expected) => {
    expect(decide(input({ identity: identity({ nameMatchScore: score }) }), NOW).outcome).toBe(
      expected,
    );
  });

  it('sends a date-of-birth mismatch to review', () => {
    const result = decide(input({ identity: identity({ dobMatch: false }) }), NOW);

    expect(result.outcome).toBe('needs_review');
    expect(codes(result)).toContain('IDENTITY_DOB_MISMATCH');
  });
});

describe('decision engine — document validity', () => {
  it('rejects an expired national ID', () => {
    const result = decide(input({ identity: identity({ idExpiryDate: '2026-02-01' }) }), NOW);

    expect(result.outcome).toBe('rejected');
    expect(codes(result)).toContain('ID_EXPIRED');
  });

  it('rejects an ID that lapses part-way through the lease', () => {
    const result = decide(input({ identity: identity({ idExpiryDate: '2027-06-01' }) }), NOW);

    expect(result.outcome).toBe('rejected');
    expect(codes(result)).toContain('ID_EXPIRES_BEFORE_LEASE_END');
  });

  it('accepts an ID valid to the last day of the term', () => {
    const result = decide(input({ identity: identity({ idExpiryDate: '2029-08-17' }) }), NOW);

    expect(result.outcome).toBe('approved');
  });
});

describe('decision engine — age', () => {
  it.each([
    ['2005-08-16', 21, 'approved'],
    ['2005-08-17', 20, 'rejected'],
  ])('date of birth %s (age %i) is %s', (dateOfBirth, _age, expected) => {
    const result = decide(
      input({
        applicant: {
          dateOfBirth,
          employmentStatus: 'employed_private',
          declaredMonthlyIncomeSar: 25_000,
        },
      }),
      NOW,
    );
    expect(result.outcome).toBe(expected);
  });

  it('rejects an applicant who would pass the maximum age during the term', () => {
    const result = decide(
      input({
        applicant: {
          dateOfBirth: '1958-08-15',
          employmentStatus: 'retired',
          declaredMonthlyIncomeSar: 25_000,
        },
      }),
      NOW,
    );

    expect(result.outcome).toBe('rejected');
    expect(codes(result)).toContain('APPLICANT_OVER_MAX_AGE_AT_TERM');
  });
});

describe('decision engine — credit score boundaries', () => {
  it.each([
    [599, 'rejected'],
    [POLICY.creditAutoDecline, 'needs_review'],
    [620, 'needs_review'],
    [649, 'needs_review'],
    [POLICY.creditAutoApprove, 'approved'],
    [720, 'approved'],
  ])('score %i resolves to %s', (score, expected) => {
    expect(decide(input({ credit: credit({ creditScore: score }) }), NOW).outcome).toBe(expected);
  });

  it('sends an applicant with no credit file to review, never to rejection', () => {
    const result = decide(
      input({
        credit: credit({
          outcome: 'not_verified',
          creditScore: null,
          monthlyIncomeSar: null,
          existingMonthlyObligationsSar: null,
        }),
      }),
      NOW,
    );

    expect(result.outcome).toBe('needs_review');
    expect(codes(result)).toContain('CREDIT_NO_RECORD');
  });

  it('sends a thin file to review', () => {
    const result = decide(input({ credit: credit({ outcome: 'ambiguous' }) }), NOW);

    expect(result.outcome).toBe('needs_review');
    expect(codes(result)).toContain('CREDIT_THIN_FILE');
  });
});

describe('decision engine — affordability', () => {
  it.each([
    [8_000, 0.4, 'approved'],
    [8_250, 0.41, 'needs_review'],
    [10_500, 0.5, 'needs_review'],
    [10_750, 0.51, 'rejected'],
  ])('obligations %i (DTI %s) resolves to %s', (obligations, expectedDti, expected) => {
    const result = decide(
      input({ credit: credit({ existingMonthlyObligationsSar: obligations }) }),
      NOW,
    );

    expect(result.computed.debtToIncomeRatio).toBeCloseTo(expectedDti, 3);
    expect(result.outcome).toBe(expected);
  });

  it('reviews when the bureau answered but reported no income', () => {
    const result = decide(input({ credit: credit({ monthlyIncomeSar: null }) }), NOW);

    expect(result.outcome).toBe('needs_review');
    expect(codes(result)).toContain('INCOME_UNVERIFIED');
  });

  it('flags a declared income far from the verified figure', () => {
    const result = decide(
      input({
        applicant: {
          dateOfBirth: '1990-01-01',
          employmentStatus: 'employed_private',
          declaredMonthlyIncomeSar: 60_000,
        },
      }),
      NOW,
    );

    expect(result.outcome).toBe('needs_review');
    expect(codes(result)).toContain('INCOME_DECLARATION_MISMATCH');
  });

  it('tolerates a declared income within the allowed drift', () => {
    const result = decide(
      input({
        applicant: {
          dateOfBirth: '1990-01-01',
          employmentStatus: 'employed_private',
          declaredMonthlyIncomeSar: 30_000,
        },
      }),
      NOW,
    );

    expect(result.outcome).toBe('approved');
  });
});

describe('decision engine — employment', () => {
  it.each(['unemployed', 'student'] as const)('sends %s to a manual assessment', (status) => {
    const result = decide(
      input({
        applicant: {
          dateOfBirth: '1990-01-01',
          employmentStatus: status,
          declaredMonthlyIncomeSar: 25_000,
        },
      }),
      NOW,
    );

    expect(result.outcome).toBe('needs_review');
    expect(codes(result)).toContain('EMPLOYMENT_NEEDS_REVIEW');
  });
});

describe('decision engine — unavailability is never a rejection', () => {
  const unavailableIdentity = identity({
    outcome: 'unavailable',
    nameMatchScore: null,
    dobMatch: null,
    idExpiryDate: null,
    failureReason: 'Provider did not respond within 2500ms.',
  });

  const unavailableCredit = credit({
    outcome: 'unavailable',
    creditScore: null,
    monthlyIncomeSar: null,
    existingMonthlyObligationsSar: null,
    failureReason: 'Provider returned an error (HTTP 503).',
  });

  it('reviews when the identity register is unreachable', () => {
    const result = decide(input({ identity: unavailableIdentity }), NOW);

    expect(result.outcome).toBe('needs_review');
    expect(result.degradedSources).toEqual(['identity']);
    expect(codes(result)).toContain('IDENTITY_UNAVAILABLE');
  });

  it('reviews when only the credit bureau is unreachable', () => {
    const result = decide(input({ credit: unavailableCredit }), NOW);

    expect(result.outcome).toBe('needs_review');
    expect(result.degradedSources).toEqual(['credit']);
  });

  it('reviews when both providers are unreachable', () => {
    const result = decide(
      input({ identity: unavailableIdentity, credit: unavailableCredit }),
      NOW,
    );

    expect(result.outcome).toBe('needs_review');
    expect(result.degradedSources).toEqual(['identity', 'credit']);
  });

  it('surfaces the operator-facing reason to the applicant in plain language', () => {
    const result = decide(input({ identity: unavailableIdentity }), NOW);
    const reason = result.reasons.find((r) => r.code === 'IDENTITY_UNAVAILABLE');

    expect(reason?.message).toContain('could not complete the identity check');
    expect(reason?.severity).toBe('warning');
  });

  it('never rejects on unavailability alone, across every employment status', () => {
    const statuses = [
      'employed_private',
      'employed_government',
      'self_employed',
      'retired',
      'student',
      'unemployed',
    ] as const;

    for (const employmentStatus of statuses) {
      const result = decide(
        input({
          applicant: { dateOfBirth: '1990-01-01', employmentStatus, declaredMonthlyIncomeSar: 25_000 },
          identity: unavailableIdentity,
          credit: unavailableCredit,
        }),
        NOW,
      );

      expect(result.outcome).not.toBe('rejected');
    }
  });

  it('still rejects on a genuine blocking reason even while a provider is down', () => {
    const result = decide(
      input({
        applicant: {
          dateOfBirth: '2010-01-01',
          employmentStatus: 'student',
          declaredMonthlyIncomeSar: 0,
        },
        credit: unavailableCredit,
      }),
      NOW,
    );

    expect(result.outcome).toBe('rejected');
    expect(codes(result)).toContain('APPLICANT_UNDER_MIN_AGE');
  });
});

describe('decision engine — reason ordering', () => {
  it('puts blocking reasons first so the decisive one leads the screen', () => {
    const result = decide(
      input({
        identity: identity({ outcome: 'ambiguous', nameMatchScore: 0.75 }),
        credit: credit({ creditScore: 500 }),
      }),
      NOW,
    );

    expect(result.outcome).toBe('rejected');
    expect(result.reasons[0]?.severity).toBe('blocking');
  });
});
