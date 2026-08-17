import { useT, type TranslationKey } from '../i18n/index.js';

export interface StepDefinition {
  id: string;
  labelKey: TranslationKey;
}

interface StepperProps {
  steps: StepDefinition[];
  currentIndex: number;
}

export function Stepper({ steps, currentIndex }: StepperProps) {
  const t = useT();
  const current = steps[currentIndex];

  return (
    <nav aria-label={t('step.progressLabel')}>
      <div className="md:hidden">
        <p className="text-xs font-semibold uppercase tracking-wider text-faint">
          {t('step.counter', { current: currentIndex + 1, total: steps.length })}
        </p>
        <p className="mt-1 text-base font-semibold text-ink">
          {current ? t(current.labelKey) : ''}
        </p>
        <ol className="mt-3 flex gap-1.5">
          {steps.map((step, index) => (
            <li
              key={step.id}
              className={[
                'h-1.5 flex-1 rounded-full transition-colors',
                index <= currentIndex ? 'bg-accent' : 'bg-border',
              ].join(' ')}
            >
              <span className="sr-only">
                {t(step.labelKey)}
                {index < currentIndex
                  ? ` ${t('step.completed')}`
                  : index === currentIndex
                    ? ` ${t('step.current')}`
                    : ''}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <ol className="hidden md:flex md:flex-col md:gap-1">
        {steps.map((step, index) => {
          const done = index < currentIndex;
          const active = index === currentIndex;

          return (
            <li key={step.id} className="flex items-center gap-3 py-2">
              <span
                aria-hidden="true"
                className={[
                  'flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors',
                  done ? 'border-accent bg-accent text-accent-ink' : '',
                  active ? 'border-accent bg-accent-soft text-accent' : '',
                  !done && !active ? 'border-border text-faint' : '',
                ].join(' ')}
              >
                {done ? '✓' : index + 1}
              </span>
              <span
                className={[
                  'text-sm transition-colors',
                  active ? 'font-semibold text-ink' : 'text-muted',
                ].join(' ')}
                aria-current={active ? 'step' : undefined}
              >
                {t(step.labelKey)}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
