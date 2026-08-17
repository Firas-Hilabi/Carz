import { randomUUID } from 'node:crypto';
import type {
  ApplicationStatus,
  Decision,
  EmploymentStatus,
} from '@carz/shared';
import { execute, query, transaction, type RowDataPacket } from '../db/pool.js';
import { blindIndex, decryptField, encryptField, hashIpAddress } from '../lib/fieldCrypto.js';

export interface ApplicationRecord {
  id: string;
  reference: string;
  fullName: string;
  email: string;
  phone: string;
  nationalIdLast4: string;
  dateOfBirth: string;
  employmentStatus: EmploymentStatus;
  declaredMonthlyIncomeSar: number;
  carId: string;
  leaseOptionId: string;
  status: ApplicationStatus;
  createdAt: string;
  updatedAt: string;
}

interface ApplicationRow extends RowDataPacket {
  id: string;
  reference: string;
  full_name: string;
  email: string;
  phone: string;
  national_id_ciphertext: Buffer;
  national_id_index: string;
  national_id_last4: string;
  date_of_birth: Date | string;
  employment_status: EmploymentStatus;
  declared_monthly_income_sar: number;
  car_id: string;
  lease_option_id: string;
  status: ApplicationStatus;
  created_at: Date;
  updated_at: Date;
}

interface DecisionRow extends RowDataPacket {
  id: string;
  application_id: string;
  verification_id: string | null;
  outcome: Decision['outcome'];
  reasons: unknown;
  degraded_sources: unknown;
  policy_version: string;
  decided_at: Date;
}

function toIsoDate(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toRecord(row: ApplicationRow): ApplicationRecord {
  return {
    id: row.id,
    reference: row.reference,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    nationalIdLast4: row.national_id_last4,
    dateOfBirth: toIsoDate(row.date_of_birth),
    employmentStatus: row.employment_status,
    declaredMonthlyIncomeSar: Number(row.declared_monthly_income_sar),
    carId: row.car_id,
    leaseOptionId: row.lease_option_id,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function generateReference(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `CZ-${out}`;
}

export interface CreateApplicationParams {
  fullName: string;
  email: string;
  phone: string;
  nationalId: string;
  dateOfBirth: string;
  employmentStatus: EmploymentStatus;
  declaredMonthlyIncomeSar: number;
  carId: string;
  leaseOptionId: string;
  consentVersion: string;
  consentGranted: boolean;
  ipAddress: string | null;
  userAgent: string | null;
}

export async function createApplication(
  params: CreateApplicationParams,
): Promise<ApplicationRecord> {
  const id = randomUUID();
  const reference = generateReference();

  await transaction(async (cx) => {
    await cx.execute(
      `INSERT INTO applications
         (id, reference, full_name, email, phone,
          national_id_ciphertext, national_id_index, national_id_last4,
          date_of_birth, employment_status, declared_monthly_income_sar,
          car_id, lease_option_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft')`,
      [
        id,
        reference,
        params.fullName,
        params.email,
        params.phone,
        encryptField(params.nationalId),
        blindIndex(params.nationalId),
        params.nationalId.slice(-4),
        params.dateOfBirth,
        params.employmentStatus,
        params.declaredMonthlyIncomeSar,
        params.carId,
        params.leaseOptionId,
      ],
    );

    await cx.execute(
      `INSERT INTO consent_records
         (id, application_id, consent_version, granted, ip_index, user_agent)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        randomUUID(),
        id,
        params.consentVersion,
        params.consentGranted ? 1 : 0,
        params.ipAddress ? hashIpAddress(params.ipAddress) : null,
        params.userAgent?.slice(0, 255) ?? null,
      ],
    );
  });

  const record = await findApplicationById(id);
  if (!record) throw new Error('Application vanished immediately after insert');
  return record;
}

export async function findApplicationById(id: string): Promise<ApplicationRecord | null> {
  const rows = await query<ApplicationRow[]>(
    'SELECT * FROM applications WHERE id = ? LIMIT 1',
    [id],
  );
  const row = rows[0];
  return row ? toRecord(row) : null;
}

export async function loadNationalIdForVerification(id: string): Promise<string | null> {
  const rows = await query<ApplicationRow[]>(
    'SELECT national_id_ciphertext FROM applications WHERE id = ? LIMIT 1',
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return decryptField(row.national_id_ciphertext);
}

export async function updateApplicationStatus(
  id: string,
  status: ApplicationStatus,
): Promise<void> {
  await execute('UPDATE applications SET status = ? WHERE id = ?', [status, id]);
}

export async function saveDecision(
  applicationId: string,
  verificationId: string | null,
  decision: Omit<Decision, 'id' | 'decidedAt'>,
): Promise<Decision> {
  const id = randomUUID();

  await execute(
    `INSERT INTO decisions
       (id, application_id, verification_id, outcome, reasons, degraded_sources, policy_version)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      applicationId,
      verificationId,
      decision.outcome,
      JSON.stringify(decision.reasons),
      JSON.stringify(decision.degradedSources),
      decision.policyVersion,
    ],
  );

  const saved = await findDecisionByApplication(applicationId);
  if (!saved) throw new Error('Decision vanished immediately after insert');
  return saved;
}

export async function findDecisionByApplication(
  applicationId: string,
): Promise<Decision | null> {
  const rows = await query<DecisionRow[]>(
    'SELECT * FROM decisions WHERE application_id = ? ORDER BY decided_at DESC LIMIT 1',
    [applicationId],
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    outcome: row.outcome,
    reasons: parseJson(row.reasons, []),
    degradedSources: parseJson(row.degraded_sources, []),
    policyVersion: row.policy_version,
    decidedAt: row.decided_at.toISOString(),
  };
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}
