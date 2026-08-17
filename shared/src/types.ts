export type EmploymentStatus =
  | 'employed_private'
  | 'employed_government'
  | 'self_employed'
  | 'retired'
  | 'student'
  | 'unemployed';

export type ApplicationStatus =
  | 'draft'
  | 'verifying'
  | 'decided'
  | 'failed';

export type DecisionOutcome = 'approved' | 'rejected' | 'needs_review';

export type VerificationStatus = 'in_progress' | 'completed' | 'failed';

export type ProviderOutcome =
  | 'verified'
  | 'not_verified'
  | 'ambiguous'
  | 'unavailable';

export type ProviderName = 'identity' | 'credit';

export interface LeaseOption {
  id: string;
  carId: string;
  termMonths: number;
  annualKm: number;
  downPaymentSar: number;
  monthlyPaymentSar: number;
}

export interface Car {
  id: string;
  make: string;
  model: string;
  year: number;
  trim: string | null;
  bodyType: string;
  priceSar: number;
  imageUrl: string | null;
  leaseOptions: LeaseOption[];
}

export interface IdentityCheckResult {
  outcome: ProviderOutcome;
  nameMatchScore: number | null;
  dobMatch: boolean | null;
  idExpiryDate: string | null;
  failureReason: string | null;
}

export interface CreditCheckResult {
  outcome: ProviderOutcome;
  creditScore: number | null;
  monthlyIncomeSar: number | null;
  existingMonthlyObligationsSar: number | null;
  failureReason: string | null;
}

export interface VerificationAttemptLog {
  provider: ProviderName;
  attemptNumber: number;
  outcome: string;
  httpStatus: number | null;
  errorClass: string | null;
  latencyMs: number;
  createdAt: string;
}

export interface VerificationSummary {
  id: string;
  status: VerificationStatus;
  correlationId: string;
  identity: IdentityCheckResult | null;
  credit: CreditCheckResult | null;
  startedAt: string;
  completedAt: string | null;
  attempts: VerificationAttemptLog[];
}

export type ReasonSeverity = 'info' | 'warning' | 'blocking';

export interface DecisionReason {
  code: string;
  message: string;
  severity: ReasonSeverity;
}

export interface Decision {
  id: string;
  outcome: DecisionOutcome;
  reasons: DecisionReason[];
  degradedSources: ProviderName[];
  policyVersion: string;
  decidedAt: string;
}

export interface ApplicationSummary {
  id: string;
  reference: string;
  fullName: string;
  email: string;
  phone: string;
  employmentStatus: EmploymentStatus;
  status: ApplicationStatus;
  car: Car | null;
  leaseOption: LeaseOption | null;
  verification: VerificationSummary | null;
  decision: Decision | null;
  createdAt: string;
  updatedAt: string;
}

export interface SensitiveApplicationFields {
  nationalIdLast4: string;
  dateOfBirth: string;
  declaredMonthlyIncomeSar: number;
  creditScore: number | null;
  verifiedMonthlyIncomeSar: number | null;
  existingMonthlyObligationsSar: number | null;
  debtToIncomeRatio: number | null;
}

export interface ApplicationResponse {
  application: ApplicationSummary;
  sealed: SealedPayload | null;
}

export interface SealedPayload {
  keyId: string;
  encryptedKey?: string;
  iv: string;
  ciphertext: string;
}

export interface PublicKeyResponse {
  keyId: string;
  alg: 'RSA-OAEP-256';
  publicJwk: JsonWebKey;
  maxAgeSeconds: number;
}

export type BreakerState = 'closed' | 'open' | 'half_open';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  db: 'up' | 'down';
  gov: Record<ProviderName, BreakerState>;
  uptimeSeconds: number;
  version: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    retryable: boolean;
    details?: unknown;
    correlationId?: string;
  };
}
