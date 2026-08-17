import type { EmploymentStatus } from '@carz/shared';

export interface FormState {
  fullName: string;
  nationalId: string;
  dateOfBirth: string;
  email: string;
  phone: string;
  employmentStatus: EmploymentStatus;
  declaredMonthlyIncomeSar: string;
  carId: string;
  leaseOptionId: string;
  consentGranted: boolean;
}

export const EMPTY_FORM: FormState = {
  fullName: '',
  nationalId: '',
  dateOfBirth: '',
  email: '',
  phone: '',
  employmentStatus: 'employed_private',
  declaredMonthlyIncomeSar: '',
  carId: '',
  leaseOptionId: '',
  consentGranted: false,
};

const DRAFT_KEY = 'carz.draft';

export function saveDraft(form: FormState): void {
  try {
    const { nationalId: _omitted, ...safe } = form;
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(safe));
  } catch {
  }
}

export function loadDraft(): FormState {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY_FORM;
    const parsed = JSON.parse(raw) as Partial<FormState>;
    return { ...EMPTY_FORM, ...parsed, nationalId: '' };
  } catch {
    return EMPTY_FORM;
  }
}

export function clearDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
  }
}
