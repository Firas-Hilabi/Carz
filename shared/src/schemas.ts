import { z } from 'zod';
import { isValidNationalId } from './nationalId.js';

export const employmentStatusSchema = z.enum([
  'employed_private',
  'employed_government',
  'self_employed',
  'retired',
  'student',
  'unemployed',
]);

export const nationalIdSchema = z
  .string()
  .trim()
  .regex(/^\d{10}$/, 'National ID must be exactly 10 digits')
  .refine(isValidNationalId, 'That National ID does not look right — please double-check it');

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^(?:\+966|00966|0)5\d{8}$/, 'Enter a Saudi mobile number, e.g. 0512345678');

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date in YYYY-MM-DD format');

const base64UrlSchema = z.string().regex(/^[A-Za-z0-9_-]+$/, 'Expected base64url');

export const sealedPayloadSchema = z.object({
  keyId: z.string().min(1),
  encryptedKey: base64UrlSchema.optional(),
  iv: base64UrlSchema,
  ciphertext: base64UrlSchema,
});

export const sealedApplicantFieldsSchema = z.object({
  nationalId: nationalIdSchema,
  dateOfBirth: isoDateSchema,
  declaredMonthlyIncomeSar: z.number().min(0).max(1_000_000),
  nonce: z.string().min(16).max(128),
  issuedAt: z.number().int().positive(),
});

export const applicantContactSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, 'Please enter your full name')
    .max(128)
    .regex(/^[\p{L}\s'-]+$/u, 'Name may only contain letters, spaces, hyphens and apostrophes'),
  email: z.email('Enter a valid email address').max(160),
  phone: phoneSchema,
  employmentStatus: employmentStatusSchema,
});

export const createApplicationSchema = applicantContactSchema.extend({
  carId: z.uuid(),
  leaseOptionId: z.uuid(),
  consentGranted: z
    .boolean()
    .refine((granted) => granted, 'We cannot run identity checks without your consent'),
  consentVersion: z.string().min(1).max(16),
  sealed: sealedPayloadSchema,
});

export const applicationFormSchema = applicantContactSchema.extend({
  nationalId: nationalIdSchema,
  dateOfBirth: isoDateSchema,
  declaredMonthlyIncomeSar: z.coerce
    .number()
    .min(1, 'Enter your monthly income')
    .max(1_000_000),
  carId: z.uuid(),
  leaseOptionId: z.uuid(),
  consentGranted: z.boolean(),
});

export const mockControlSchema = z.object({
  forceOutage: z.boolean().optional(),
  mode: z.enum(['scenario', 'random']).optional(),
  extraLatencyMs: z.number().int().min(0).max(30_000).optional(),
});

export const identityProviderResponseSchema = z.object({
  status: z.enum(['verified', 'not_verified', 'ambiguous']),
  nameMatchScore: z.number().min(0).max(1),
  dobMatch: z.boolean(),
  idExpiryDate: isoDateSchema,
  recordId: z.string().optional(),
});

export const creditProviderResponseSchema = z.object({
  bureauStatus: z.enum(['ok', 'thin_file', 'no_record']),
  creditScore: z.number().int().min(300).max(900).nullable(),
  monthlyIncomeSar: z.number().min(0).nullable(),
  existingMonthlyObligationsSar: z.number().min(0).nullable(),
  reportId: z.string().optional(),
});

export const identityProviderRequestSchema = z.object({
  nationalId: nationalIdSchema,
  fullName: z.string().min(1).max(128),
  dateOfBirth: isoDateSchema,
});

export const creditProviderRequestSchema = z.object({
  nationalId: nationalIdSchema,
  declaredMonthlyIncomeSar: z.number().min(0).optional(),
});

export type SealedPayloadInput = z.infer<typeof sealedPayloadSchema>;
export type SealedApplicantFields = z.infer<typeof sealedApplicantFieldsSchema>;
export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;
export type ApplicationFormValues = z.infer<typeof applicationFormSchema>;
export type IdentityProviderResponse = z.infer<typeof identityProviderResponseSchema>;
export type CreditProviderResponse = z.infer<typeof creditProviderResponseSchema>;
export type MockControlInput = z.infer<typeof mockControlSchema>;
