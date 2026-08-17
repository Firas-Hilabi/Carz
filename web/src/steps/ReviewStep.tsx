import type { Car, LeaseOption } from '@carz/shared';
import { Money } from '../components/Money.js';
import { Checkbox, SectionTitle } from '../components/ui.js';
import { useLocale, useT, type TranslationKey } from '../i18n/index.js';
import { formatDate, formatNumber, maskNationalId } from '../lib/format.js';
import type { FieldErrors } from '../lib/validation.js';
import type { FormState } from '../formState.js';
import type { ReactNode } from 'react';

interface ReviewStepProps {
  values: FormState;
  car: Car | null;
  leaseOption: LeaseOption | null;
  errors: FieldErrors;
  onChange: <K extends keyof FormState>(field: K, value: FormState[K]) => void;
  onEditDetails: () => void;
  onEditCar: () => void;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="shrink-0 text-xs text-muted">{label}</dt>
      <dd className="text-end text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

export function ReviewStep({
  values,
  car,
  leaseOption,
  errors,
  onChange,
  onEditDetails,
  onEditCar,
}: ReviewStepProps) {
  const t = useT();
  const { intlLocale } = useLocale();

  const bodyLabel = (bodyType: string) => {
    const key = `body.${bodyType}` as TranslationKey;
    const label = t(key);
    return label === key ? bodyType : label;
  };

  return (
    <div>
      <SectionTitle title={t('review.title')} description={t('review.subtitle')} />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="mb-1 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-ink">{t('review.yourDetails')}</h3>
            <button
              type="button"
              onClick={onEditDetails}
              className="text-xs font-semibold text-accent underline underline-offset-4"
            >
              {t('review.edit')}
            </button>
          </div>
          <dl className="divide-y divide-border">
            <Row label={t('review.name')}>{values.fullName || '—'}</Row>
            <Row label={t('review.nationalId')}>
              <span dir="ltr">{maskNationalId(values.nationalId.slice(-4))}</span>
            </Row>
            <Row label={t('review.dateOfBirth')}>
              {values.dateOfBirth ? formatDate(intlLocale, values.dateOfBirth) : '—'}
            </Row>
            <Row label={t('review.email')}>
              <span dir="ltr">{values.email || '—'}</span>
            </Row>
            <Row label={t('review.phone')}>
              <span dir="ltr">{values.phone || '—'}</span>
            </Row>
            <Row label={t('review.employment')}>{t(`employment.${values.employmentStatus}`)}</Row>
            <Row label={t('review.declaredIncome')}>
              {values.declaredMonthlyIncomeSar ? (
                <span className="inline-flex items-baseline gap-1">
                  <Money amount={Number(values.declaredMonthlyIncomeSar)} />
                  <span className="text-xs text-muted">{t('review.perMonthSuffix')}</span>
                </span>
              ) : (
                '—'
              )}
            </Row>
          </dl>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="mb-1 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-ink">{t('review.yourLease')}</h3>
            <button
              type="button"
              onClick={onEditCar}
              className="text-xs font-semibold text-accent underline underline-offset-4"
            >
              {t('review.edit')}
            </button>
          </div>
          <dl className="divide-y divide-border">
            <Row label={t('review.vehicle')}>
              {car ? <span dir="ltr">{`${car.make} ${car.model} ${car.year}`}</span> : '—'}
            </Row>
            <Row label={t('review.trim')}>
              {car?.trim ?? (car ? bodyLabel(car.bodyType) : '—')}
            </Row>
            <Row label={t('review.term')}>
              {leaseOption ? t('car.termMonths', { months: leaseOption.termMonths }) : '—'}
            </Row>
            <Row label={t('review.mileage')}>
              {leaseOption
                ? t('car.annualKm', { km: formatNumber(intlLocale, leaseOption.annualKm) })
                : '—'}
            </Row>
            <Row label={t('review.downPayment')}>
              {leaseOption ? <Money amount={leaseOption.downPaymentSar} /> : '—'}
            </Row>
            <Row label={t('review.monthlyPayment')}>
              {leaseOption ? (
                <span className="inline-flex items-baseline gap-1">
                  <Money amount={leaseOption.monthlyPaymentSar} />
                  <span className="text-xs text-muted">{t('review.perMonthSuffix')}</span>
                </span>
              ) : (
                '—'
              )}
            </Row>
          </dl>
        </section>
      </div>

      <div className="mt-5 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <Checkbox
          checked={values.consentGranted}
          onChange={(checked) => onChange('consentGranted', checked)}
          error={errors.consentGranted}
        >
          {t('review.consent')}
        </Checkbox>

        <p className="mt-3 border-t border-border pt-3 text-xs leading-relaxed text-faint">
          {t('review.retention')}
        </p>
      </div>
    </div>
  );
}
