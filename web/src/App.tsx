import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Car, ScenarioSample } from '@carz/shared';
import { ApiError, api, type ApplicationView } from './api/client.js';
import { ServiceDownNotice } from './components/Notices.js';
import { LanguageToggle } from './components/LanguageToggle.js';
import { Stepper, type StepDefinition } from './components/Stepper.js';
import { Button } from './components/ui.js';
import { useT } from './i18n/index.js';
import { EMPTY_FORM, clearDraft, loadDraft, saveDraft, type FormState } from './formState.js';
import { useApplicationPolling } from './hooks/useApplicationPolling.js';
import { CarStep } from './steps/CarStep.js';
import { DecisionStep } from './steps/DecisionStep.js';
import { DetailsStep } from './steps/DetailsStep.js';
import { ReviewStep } from './steps/ReviewStep.js';
import { VerifyingStep } from './steps/VerifyingStep.js';
import {
  carStepSchema,
  consentStepSchema,
  detailsStepSchema,
  validate,
  type FieldErrors,
} from './lib/validation.js';

type StepId = 'details' | 'car' | 'review' | 'verifying' | 'decision';

const STEPS: StepDefinition[] = [
  { id: 'details', labelKey: 'step.details' },
  { id: 'car', labelKey: 'step.car' },
  { id: 'review', labelKey: 'step.review' },
  { id: 'decision', labelKey: 'step.decision' },
];

const RAIL_INDEX: Record<StepId, number> = {
  details: 0,
  car: 1,
  review: 2,
  verifying: 3,
  decision: 3,
};

export default function App() {
  const t = useT();
  const [step, setStep] = useState<StepId>('details');
  const [form, setForm] = useState<FormState>(() => loadDraft());
  const [errors, setErrors] = useState<FieldErrors>({});

  const [cars, setCars] = useState<Car[]>([]);
  const [carsLoading, setCarsLoading] = useState(true);

  const [applicationId, setApplicationId] = useState<string | null>(null);
  const [finalView, setFinalView] = useState<ApplicationView | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<ApiError | null>(null);

  const [fatalError, setFatalError] = useState<ApiError | null>(null);
  const [recovering, setRecovering] = useState(false);

  const headingRef = useRef<HTMLHeadingElement>(null);

  const localisedErrors = useMemo<FieldErrors>(() => {
    const out: FieldErrors = {};
    for (const [field, message] of Object.entries(errors)) {
      const key = `error.${field}` as Parameters<typeof t>[0];
      const translated = t(key);
      out[field] = translated === key ? message : translated;
    }
    return out;
  }, [errors, t]);

  const loadCars = useCallback(async () => {
    setCarsLoading(true);
    try {
      setCars(await api.listCars());
      setFatalError(null);
    } catch (error) {
      if (error instanceof ApiError && error.isServiceDown) setFatalError(error);
    } finally {
      setCarsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCars();
  }, [loadCars]);

  useEffect(() => {
    saveDraft(form);
  }, [form]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const polling = useApplicationPolling(applicationId, step === 'verifying');

  useEffect(() => {
    const view = polling.view;
    if (!view) return;

    if (view.application.decision || view.application.status === 'failed') {
      setFinalView(view);
      setStep('decision');
    }
  }, [polling.view]);

  useEffect(() => {
    if (polling.error?.isServiceDown) setFatalError(polling.error);
  }, [polling.error]);

  const selectedCar = useMemo(
    () => cars.find((car) => car.id === form.carId) ?? null,
    [cars, form.carId],
  );

  const selectedLease = useMemo(
    () => selectedCar?.leaseOptions.find((option) => option.id === form.leaseOptionId) ?? null,
    [selectedCar, form.leaseOptionId],
  );

  const updateField = useCallback(
    <K extends keyof FormState>(field: K, value: FormState[K]) => {
      setForm((current) => ({ ...current, [field]: value }));
      setErrors((current) => {
        if (!current[field as string]) return current;
        const next = { ...current };
        delete next[field as string];
        return next;
      });
    },
    [],
  );

  const applyScenario = useCallback(
    (scenario: ScenarioSample) => {
      const firstCar = cars[0];
      const firstLease = firstCar?.leaseOptions[0];

      setForm((current) => ({
        ...current,
        fullName: scenario.applicant.fullName,
        email: scenario.applicant.email,
        phone: scenario.applicant.phone,
        dateOfBirth: scenario.applicant.dateOfBirth,
        employmentStatus: scenario.applicant.employmentStatus,
        declaredMonthlyIncomeSar: String(scenario.applicant.declaredMonthlyIncomeSar),
        nationalId: scenario.sampleNationalId,
        carId: current.carId || firstCar?.id || '',
        leaseOptionId: current.leaseOptionId || firstLease?.id || '',
      }));
      setErrors({});
    },
    [cars],
  );

  const selectCar = useCallback((carId: string) => {
    setForm((current) => ({
      ...current,
      carId,
      leaseOptionId: current.carId === carId ? current.leaseOptionId : '',
    }));
    setErrors({});
  }, []);

  const goBack = () => {
    if (step === 'car') setStep('details');
    if (step === 'review') setStep('car');
  };

  const submit = async () => {
    const consentErrors = validate(consentStepSchema, { consentGranted: form.consentGranted });
    if (consentErrors) {
      setErrors(consentErrors);
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const created = await api.createApplication({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        employmentStatus: form.employmentStatus,
        nationalId: form.nationalId,
        dateOfBirth: form.dateOfBirth,
        declaredMonthlyIncomeSar: Number(form.declaredMonthlyIncomeSar),
        carId: form.carId,
        leaseOptionId: form.leaseOptionId,
        consentGranted: form.consentGranted,
      });

      setApplicationId(created.application.id);

      await api.startVerification(created.application.id);
      setStep('verifying');
    } catch (error) {
      const apiError =
        error instanceof ApiError
          ? error
          : new ApiError('INTERNAL_ERROR', 'Something went wrong. Please try again.', 0, true);

      if (apiError.isServiceDown) {
        setFatalError(apiError);
      } else if (apiError.code === 'VALIDATION_FAILED' && Array.isArray(apiError.details)) {
        const mapped: FieldErrors = {};
        for (const detail of apiError.details as Array<{ path: string; message: string }>) {
          mapped[detail.path] = detail.message;
        }
        setErrors(mapped);
        setStep(mapped.carId || mapped.leaseOptionId ? 'car' : 'details');
      } else {
        setSubmitError(apiError);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const goNext = () => {
    if (step === 'details') {
      const found = validate(detailsStepSchema, {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        employmentStatus: form.employmentStatus,
        nationalId: form.nationalId,
        dateOfBirth: form.dateOfBirth,
        declaredMonthlyIncomeSar: form.declaredMonthlyIncomeSar,
      });
      if (found) {
        setErrors(found);
        return;
      }
      setErrors({});
      setStep('car');
      return;
    }

    if (step === 'car') {
      const found = validate(carStepSchema, {
        carId: form.carId,
        leaseOptionId: form.leaseOptionId,
      });
      if (found) {
        setErrors(found);
        return;
      }
      setErrors({});
      setStep('review');
      return;
    }

    if (step === 'review') void submit();
  };

  const startOver = () => {
    clearDraft();
    setForm(EMPTY_FORM);
    setErrors({});
    setApplicationId(null);
    setFinalView(null);
    setSubmitError(null);
    setStep('details');
  };

  const retryAfterOutage = async () => {
    setRecovering(true);
    try {
      await loadCars();
    } finally {
      setRecovering(false);
    }
  };

  if (fatalError) {
    return (
      <Shell>
        <ServiceDownNotice
          error={fatalError}
          onRetry={() => void retryAfterOutage()}
          retrying={recovering}
        />
      </Shell>
    );
  }

  const showNav = step === 'details' || step === 'car' || step === 'review';
  const nextLabel = step === 'review' ? t('nav.submit') : t('nav.continue');

  return (
    <Shell>
      <div className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[15rem_1fr] lg:gap-10 lg:py-10">
        <div className="lg:sticky lg:top-10 lg:self-start">
          <Stepper steps={STEPS} currentIndex={RAIL_INDEX[step]} />
        </div>

        <main className="min-w-0">
          <h1 ref={headingRef} tabIndex={-1} className="sr-only">
            {t('step.srHeading', {
              step: t(STEPS[RAIL_INDEX[step]]?.labelKey ?? 'step.details'),
            })}
          </h1>

          <div key={step} className="animate-step-in">
            {step === 'details' && (
              <DetailsStep
                values={form}
                errors={localisedErrors}
                onChange={updateField}
                onPickScenario={applyScenario}
              />
            )}

            {step === 'car' && (
              <CarStep
                cars={cars}
                loading={carsLoading}
                selectedCarId={form.carId}
                selectedLeaseOptionId={form.leaseOptionId}
                errors={localisedErrors}
                onSelectCar={selectCar}
                onSelectLease={(id) => updateField('leaseOptionId', id)}
              />
            )}

            {step === 'review' && (
              <ReviewStep
                values={form}
                car={selectedCar}
                leaseOption={selectedLease}
                errors={localisedErrors}
                onChange={updateField}
                onEditDetails={() => setStep('details')}
                onEditCar={() => setStep('car')}
              />
            )}

            {step === 'verifying' && (
              <VerifyingStep
                verification={polling.view?.application.verification ?? null}
                elapsedMs={polling.elapsedMs}
                takingLonger={polling.takingLonger}
                error={polling.error}
                onRetry={() => applicationId && setStep('verifying')}
              />
            )}

            {step === 'decision' && finalView && (
              <DecisionStep view={finalView} onStartOver={startOver} />
            )}
          </div>

          {submitError && (
            <p role="alert" className="mt-4 text-sm font-medium text-negative">
              {submitError.message}
            </p>
          )}

          {showNav && (
            <>
              <div className="mt-8 hidden items-center justify-between gap-3 sm:flex">
                <Button
                  variant="ghost"
                  onClick={goBack}
                  disabled={step === 'details'}
                  className={step === 'details' ? 'invisible' : ''}
                >
                  {t('nav.back')}
                </Button>
                <Button onClick={goNext} loading={submitting}>
                  {nextLabel}
                </Button>
              </div>

              <div className="h-24 sm:hidden" aria-hidden="true" />
              <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:hidden">
                <div className="flex items-center gap-3">
                  {step !== 'details' && (
                    <Button variant="secondary" onClick={goBack}>
                  {t('nav.back')}
                </Button>
                  )}
                  <Button onClick={goNext} loading={submitting} fullWidth>
                    {nextLabel}
                  </Button>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-lg bg-accent text-sm font-black text-accent-ink"
          >
            C
          </span>
          <div>
            <p className="text-sm font-bold tracking-tight text-ink">{t('app.name')}</p>
            <p className="text-xs text-muted">{t('app.tagline')}</p>
          </div>

          <div className="ms-auto">
            <LanguageToggle />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
