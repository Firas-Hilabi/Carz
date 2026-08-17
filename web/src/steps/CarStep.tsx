import { useState } from 'react';
import type { Car } from '@carz/shared';
import { CarArt } from '../components/CarArt.js';
import { Money } from '../components/Money.js';
import { SectionTitle, Skeleton, StatusPill, TextField } from '../components/ui.js';
import { useLocale, useT, type TranslationKey } from '../i18n/index.js';
import { formatNumber } from '../lib/format.js';
import type { FieldErrors } from '../lib/validation.js';

interface CarStepProps {
  cars: Car[];
  loading: boolean;
  selectedCarId: string;
  selectedLeaseOptionId: string;
  errors: FieldErrors;
  onSelectCar: (carId: string) => void;
  onSelectLease: (leaseOptionId: string) => void;
}

function normalise(value: string): string {
  return value.toLowerCase().replace(/[أإآ]/g, 'ا').trim();
}

export function CarStep({
  cars,
  loading,
  selectedCarId,
  selectedLeaseOptionId,
  errors,
  onSelectCar,
  onSelectLease,
}: CarStepProps) {
  const t = useT();
  const { intlLocale } = useLocale();
  const [query, setQuery] = useState('');

  const bodyLabel = (bodyType: string) => {
    const key = `body.${bodyType}` as TranslationKey;
    const label = t(key);
    return label === key ? bodyType : label;
  };

  const needle = normalise(query);
  const filtered = needle
    ? cars.filter((car) =>
        normalise(
          `${car.make} ${car.model} ${car.trim ?? ''} ${car.bodyType} ${bodyLabel(car.bodyType)} ${car.year}`,
        ).includes(needle),
      )
    : cars;

  const selectedCar = cars.find((car) => car.id === selectedCarId) ?? null;

  return (
    <div>
      <SectionTitle title={t('car.title')} description={t('car.subtitle')} />

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-44" />
          ))}
        </div>
      ) : (
        <>
          <div className="mb-4">
            <TextField
              label={t('car.searchLabel')}
              type="search"
              placeholder={t('car.searchPlaceholder')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              adornment={
                <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="9" cy="9" r="5.5" />
                  <path d="m13.2 13.2 3.3 3.3" strokeLinecap="round" />
                </svg>
              }
            />
            <p className="mt-1.5 text-xs text-faint" aria-live="polite">
              {query
                ? t('car.showingSome', { shown: filtered.length, count: cars.length })
                : t('car.showingAll', { count: cars.length })}
            </p>
          </div>

          {errors.carId && (
            <p role="alert" className="mb-3 text-sm font-medium text-negative">
              {errors.carId}
            </p>
          )}

          {filtered.length === 0 ? (
            <p className="rounded-xl border border-border bg-surface px-4 py-6 text-center text-sm text-muted">
              {t('car.noMatches')}
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {filtered.map((car) => {
                const selected = car.id === selectedCarId;
                const cheapest = Math.min(...car.leaseOptions.map((o) => o.monthlyPaymentSar));

                return (
                  <li key={car.id}>
                    <button
                      type="button"
                      onClick={() => onSelectCar(car.id)}
                      aria-pressed={selected}
                      className={[
                        'w-full rounded-2xl border bg-surface p-4 text-start transition-all',
                        selected
                          ? 'border-accent ring-2 ring-accent/30'
                          : 'border-border hover:border-border-strong',
                      ].join(' ')}
                    >
                      <CarArt bodyType={car.bodyType} className="h-20 w-full" />

                      <div className="mt-3 flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-ink" dir="ltr">
                            {car.make} {car.model}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">
                            {car.year} · {car.trim ?? bodyLabel(car.bodyType)}
                          </p>
                        </div>
                        {selected && <StatusPill tone="accent">{t('car.selected')}</StatusPill>}
                      </div>

                      <p className="mt-3 text-xs text-muted">
                        {t('car.from')}{' '}
                        <Money amount={cheapest} className="text-sm font-bold text-ink" />
                        {t('car.perMonth')}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {selectedCar && (
        <div className="mt-8 animate-step-in">
          <h3 className="text-base font-semibold text-ink">
            {t('car.termsFor', { car: `${selectedCar.make} ${selectedCar.model}` })}
          </h3>
          {errors.leaseOptionId && (
            <p role="alert" className="mt-2 text-sm font-medium text-negative">
              {errors.leaseOptionId}
            </p>
          )}

          <ul className="mt-3 grid gap-2.5 lg:grid-cols-3">
            {selectedCar.leaseOptions.map((option) => {
              const selected = option.id === selectedLeaseOptionId;

              return (
                <li key={option.id}>
                  <button
                    type="button"
                    onClick={() => onSelectLease(option.id)}
                    aria-pressed={selected}
                    className={[
                      'w-full rounded-xl border bg-surface px-4 py-3.5 text-start transition-all',
                      selected
                        ? 'border-accent ring-2 ring-accent/30'
                        : 'border-border hover:border-border-strong',
                    ].join(' ')}
                  >
                    <p className="flex items-baseline gap-1.5">
                      <Money amount={option.monthlyPaymentSar} className="text-lg font-bold text-ink" />
                      <span className="text-xs text-muted">{t('car.perMonth')}</span>
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {t('car.termMonths', { months: option.termMonths })} ·{' '}
                      {t('car.annualKm', { km: formatNumber(intlLocale, option.annualKm) })}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-faint">
                      <Money amount={option.downPaymentSar} />
                      <span>{t('review.downPayment')}</span>
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
