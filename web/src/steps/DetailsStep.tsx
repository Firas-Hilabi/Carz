import type { ScenarioSample } from '@carz/shared';
import { Combobox } from '../components/Combobox.js';
import { DateField } from '../components/DateField.js';
import { RiyalSymbol } from '../components/RiyalSymbol.js';
import { SimulationPanel } from '../components/SimulationPanel.js';
import { SectionTitle, TextField } from '../components/ui.js';
import { useT } from '../i18n/index.js';
import { EMPLOYMENT_VALUES } from '../lib/format.js';
import type { FieldErrors } from '../lib/validation.js';
import type { FormState } from '../formState.js';

interface DetailsStepProps {
  values: FormState;
  errors: FieldErrors;
  onChange: <K extends keyof FormState>(field: K, value: FormState[K]) => void;
  onPickScenario: (scenario: ScenarioSample) => void;
}

export function DetailsStep({ values, errors, onChange, onPickScenario }: DetailsStepProps) {
  const t = useT();

  const employmentOptions = EMPLOYMENT_VALUES.map((value) => ({
    value,
    label: t(`employment.${value}`),
  }));

  return (
    <div>
      <SectionTitle title={t('details.title')} description={t('details.subtitle')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <TextField
            label={t('details.fullName')}
            required
            autoComplete="name"
            placeholder={t('details.fullNamePlaceholder')}
            value={values.fullName}
            error={errors.fullName}
            onChange={(event) => onChange('fullName', event.target.value)}
          />
        </div>

        <TextField
          label={t('details.nationalId')}
          required
          inputMode="numeric"
          maxLength={10}
          autoComplete="off"
          placeholder={t('details.nationalIdPlaceholder')}
          hint={t('details.nationalIdHint')}
          value={values.nationalId}
          error={errors.nationalId}
          onChange={(event) =>
            onChange('nationalId', event.target.value.replace(/\D/g, '').slice(0, 10))
          }
        />

        <DateField
          label={t('details.dateOfBirth')}
          required
          value={values.dateOfBirth}
          error={errors.dateOfBirth}
          onChange={(iso) => onChange('dateOfBirth', iso)}
        />

        <TextField
          label={t('details.email')}
          required
          type="email"
          inputMode="email"
          autoComplete="email"
          dir="ltr"
          placeholder={t('details.emailPlaceholder')}
          value={values.email}
          error={errors.email}
          onChange={(event) => onChange('email', event.target.value)}
        />

        <TextField
          label={t('details.phone')}
          required
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder={t('details.phonePlaceholder')}
          value={values.phone}
          error={errors.phone}
          onChange={(event) => onChange('phone', event.target.value)}
        />

        <Combobox
          label={t('details.employment')}
          required
          options={employmentOptions}
          value={values.employmentStatus}
          error={errors.employmentStatus}
          onChange={(value) =>
            onChange('employmentStatus', value as FormState['employmentStatus'])
          }
        />

        <TextField
          label={t('details.income')}
          required
          inputMode="numeric"
          placeholder={t('details.incomePlaceholder')}
          hint={t('details.incomeHint')}
          adornment={<RiyalSymbol />}
          value={values.declaredMonthlyIncomeSar}
          error={errors.declaredMonthlyIncomeSar}
          onChange={(event) =>
            onChange('declaredMonthlyIncomeSar', event.target.value.replace(/[^\d]/g, ''))
          }
        />
      </div>

      <p className="mt-5 flex items-start gap-2 rounded-xl border border-border bg-canvas px-3.5 py-3 text-xs leading-relaxed text-muted">
        <span aria-hidden="true">🔒</span>
        <span>{t('details.privacy')}</span>
      </p>

      <SimulationPanel onPickScenario={onPickScenario} />
    </div>
  );
}
