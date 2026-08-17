import { Suspense, lazy, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocale, useT } from '../i18n/index.js';
import { formatDate, fromIsoDate, toIsoDate } from '../lib/format.js';
import { FieldShell, Skeleton } from './ui.js';

const Calendar = lazy(() => import('./Calendar.js'));

interface DateFieldProps {
  label: string;
  value: string;
  onChange: (isoDate: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  fromYear?: number;
  toYear?: number;
}

export function DateField({
  label,
  value,
  onChange,
  error,
  hint,
  required,
  fromYear,
  toYear,
}: DateFieldProps) {
  const t = useT();
  const { locale, dir, intlLocale } = useLocale();
  const dialogId = useId();

  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => setText(value), [value]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const currentYear = new Date().getFullYear();
  const startYear = fromYear ?? currentYear - 100;
  const endYear = toYear ?? currentYear;

  const selected = useMemo(() => fromIsoDate(value), [value]);

  return (
    <FieldShell label={label} error={error} hint={hint} required={required}>
      {({ inputId, describedBy }) => (
        <div ref={containerRef} className="relative">
          <input
            id={inputId}
            type="text"
            inputMode="numeric"
            autoComplete="bday"
            placeholder="YYYY-MM-DD"
            value={text}
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            onChange={(event) => {
              const next = event.target.value;
              setText(next);
              if (/^\d{4}-\d{2}-\d{2}$/.test(next) && fromIsoDate(next)) onChange(next);
              else if (next === '') onChange('');
            }}
            className={[
              'min-h-11 w-full rounded-xl border bg-surface pe-11 ps-3.5 text-base text-ink',
              'transition-colors placeholder:text-faint sm:text-sm',
              error ? 'border-negative' : 'border-border-strong focus:border-accent',
            ].join(' ')}
          />

          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            aria-label={open ? t('form.closeCalendar') : t('form.openCalendar')}
            aria-expanded={open}
            aria-controls={dialogId}
            className="absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-e-xl text-muted transition-colors hover:text-accent"
          >
            <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6">
              <rect x="3" y="4.5" width="14" height="13" rx="2.5" />
              <path d="M3 8.5h14M7 2.5v4M13 2.5v4" strokeLinecap="round" />
            </svg>
          </button>

          {open && (
            <div
              id={dialogId}
              role="dialog"
              aria-label={label}
              className="absolute z-30 mt-1 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-surface p-3 shadow-xl"
            >
              <Suspense fallback={<Skeleton className="h-64 w-72" />}>
                <Calendar
                  locale={locale}
                  dir={dir}
                  selected={selected}
                  startYear={startYear}
                  endYear={endYear}
                  onSelect={(date) => {
                    onChange(toIsoDate(date));
                    setOpen(false);
                  }}
                />
              </Suspense>

              {value && (
                <div className="mt-2 flex items-center justify-between gap-3 border-t border-border pt-2">
                  <span className="text-xs text-muted">{formatDate(intlLocale, value)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      onChange('');
                      setText('');
                      setOpen(false);
                    }}
                    className="text-xs font-semibold text-accent underline underline-offset-4"
                  >
                    {t('form.clear')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </FieldShell>
  );
}
