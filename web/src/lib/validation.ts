import { z } from 'zod';
import { applicantContactSchema, isoDateSchema, nationalIdSchema } from '@carz/shared';

const dateOfBirthSchema = isoDateSchema.superRefine((value, ctx) => {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    ctx.addIssue({ code: 'custom', message: 'Enter a valid date' });
    return;
  }
  if (date.getTime() > Date.now()) {
    ctx.addIssue({ code: 'custom', message: 'Date of birth cannot be in the future' });
  }
  const oldest = new Date();
  oldest.setUTCFullYear(oldest.getUTCFullYear() - 100);
  if (date.getTime() < oldest.getTime()) {
    ctx.addIssue({ code: 'custom', message: 'Please check the year' });
  }
});

export const detailsStepSchema = applicantContactSchema.extend({
  nationalId: nationalIdSchema,
  dateOfBirth: dateOfBirthSchema,
  declaredMonthlyIncomeSar: z.coerce
    .number({ error: 'Enter your monthly income' })
    .min(1, 'Enter your monthly income')
    .max(1_000_000, 'That figure looks too high — please check it'),
});

export const carStepSchema = z.object({
  carId: z.uuid('Choose a car'),
  leaseOptionId: z.uuid('Choose a lease term'),
});

export const consentStepSchema = z.object({
  consentGranted: z
    .boolean()
    .refine((granted) => granted, 'We need your consent to run these checks'),
});

export type FieldErrors = Record<string, string>;

export function validate(schema: z.ZodType, value: unknown): FieldErrors | null {
  const result = schema.safeParse(value);
  if (result.success) return null;

  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || 'form';
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}
