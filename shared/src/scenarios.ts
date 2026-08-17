import { withCheckDigit } from './nationalId.js';
import type { EmploymentStatus } from './types.js';

export type ScenarioCode =
  | '0001' | '0002' | '0003' | '0004' | '0005' | '0006'
  | '0007' | '0008' | '0009' | '0010' | '0011' | '0012';

export type ExpectedOutcome = 'approved' | 'rejected' | 'needs_review';

export interface ScenarioApplicant {
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  employmentStatus: EmploymentStatus;
  declaredMonthlyIncomeSar: number;
}

export interface ScenarioDefinition {
  code: ScenarioCode;
  title: string;
  behaviour: string;
  expected: ExpectedOutcome;
  expectedWhy: string;
  category: 'happy' | 'rejection' | 'ambiguity' | 'failure';
  applicant: ScenarioApplicant;
}

function applicant(
  fullName: string,
  phone: string,
  overrides: Partial<ScenarioApplicant> = {},
): ScenarioApplicant {
  return {
    fullName,
    email: `${fullName.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
    phone,
    dateOfBirth: '1992-03-14',
    employmentStatus: 'employed_private',
    declaredMonthlyIncomeSar: 25_000,
    ...overrides,
  };
}

export const SCENARIOS: ScenarioDefinition[] = [
  {
    code: '0001',
    title: 'Clean approval',
    behaviour: 'Identity verified, name match 0.98, credit score 720, healthy income.',
    expected: 'approved',
    expectedWhy: 'Every check passes comfortably inside policy.',
    category: 'happy',
    applicant: applicant('Nora Al Harbi', '0512345678'),
  },
  {
    code: '0002',
    title: 'Identity not verified',
    behaviour: 'Government register returns not_verified — no matching record.',
    expected: 'rejected',
    expectedWhy: 'A definitive negative from the authoritative source is a hard stop.',
    category: 'rejection',
    applicant: applicant('Faisal Al Otaibi', '0523456781'),
  },
  {
    code: '0003',
    title: 'Ambiguous name match',
    behaviour: 'Identity verified but name match is only 0.71.',
    expected: 'needs_review',
    expectedWhy: 'Close but not conclusive. A human compares the documents; we do not guess.',
    category: 'ambiguity',
    applicant: applicant('Sara Al Qahtani', '0534567812'),
  },
  {
    code: '0004',
    title: 'Provider down (503)',
    behaviour: 'Identity endpoint returns HTTP 503 on every attempt, including retries.',
    expected: 'needs_review',
    expectedWhy: 'We have no evidence either way. Our outage is not the applicant’s fault.',
    category: 'failure',
    applicant: applicant('Omar Al Dossari', '0545678123'),
  },
  {
    code: '0005',
    title: 'Provider hangs',
    behaviour: 'Identity endpoint never responds (15s). Every attempt hits the timeout.',
    expected: 'needs_review',
    expectedWhy: 'Deadline exceeded, so the answer is unknown — routed to a human, not rejected.',
    category: 'failure',
    applicant: applicant('Layla Al Ghamdi', '0556781234'),
  },
  {
    code: '0006',
    title: 'Slow but healthy',
    behaviour: 'Identity responds successfully after ~2.0s, inside the per-attempt timeout.',
    expected: 'approved',
    expectedWhy: 'Proves the timeout is tuned for real latency rather than trigger-happy.',
    category: 'happy',
    applicant: applicant('Khalid Al Zahrani', '0567812345'),
  },
  {
    code: '0007',
    title: 'Malformed response',
    behaviour: 'Returns HTTP 200 with an unrecognised status value and a missing field.',
    expected: 'needs_review',
    expectedWhy: 'Schema validation rejects it. A mangled 200 is not a pass.',
    category: 'failure',
    applicant: applicant('Reem Al Shammari', '0578123456'),
  },
  {
    code: '0008',
    title: 'Transient failure, recovers',
    behaviour: 'HTTP 500 on the first two attempts, then 200 on the third.',
    expected: 'approved',
    expectedWhy: 'Retry with backoff absorbs a blip that would otherwise be a false review.',
    category: 'failure',
    applicant: applicant('Yousef Al Mutairi', '0581234567'),
  },
  {
    code: '0009',
    title: 'Partial evidence',
    behaviour: 'Identity succeeds; the credit bureau is down.',
    expected: 'needs_review',
    expectedWhy: 'Half the picture is not enough to approve, and not grounds to reject.',
    category: 'failure',
    applicant: applicant('Hind Al Anazi', '0592345678'),
  },
  {
    code: '0010',
    title: 'Expired ID',
    behaviour: 'Identity verified, but the ID expired six months ago.',
    expected: 'rejected',
    expectedWhy: 'A lease cannot be underwritten against an expired identity document.',
    category: 'rejection',
    applicant: applicant('Bandar Al Subaie', '0503456789'),
  },
  {
    code: '0011',
    title: 'Borderline credit',
    behaviour: 'Identity verified, credit score 620 — inside the grey band.',
    expected: 'needs_review',
    expectedWhy: 'Between the automatic-approve and automatic-decline thresholds.',
    category: 'ambiguity',
    applicant: applicant('Maha Al Juhani', '0514567890', { declaredMonthlyIncomeSar: 15_000 }),
  },
  {
    code: '0012',
    title: 'Over-leveraged',
    behaviour: 'Good score, but existing obligations put debt-to-income at 0.62.',
    expected: 'rejected',
    expectedWhy: 'Affordability fails on the numbers, independent of identity.',
    category: 'rejection',
    applicant: applicant('Turki Al Balawi', '0525678901', { declaredMonthlyIncomeSar: 9_000 }),
  },
];

const SAMPLE_PREFIX = '10234';

export function sampleNationalIdFor(code: ScenarioCode): string {
  return withCheckDigit(SAMPLE_PREFIX + code);
}

export interface ScenarioSample extends ScenarioDefinition {
  sampleNationalId: string;
}

export function scenarioSamples(): ScenarioSample[] {
  return SCENARIOS.map((scenario) => ({
    ...scenario,
    sampleNationalId: sampleNationalIdFor(scenario.code),
  }));
}

export function findScenario(code: string): ScenarioDefinition | undefined {
  return SCENARIOS.find((scenario) => scenario.code === code);
}
