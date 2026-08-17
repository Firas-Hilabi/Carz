import { useState, type ReactNode } from 'react';
import type { DecisionOutcome, DecisionReason, SensitiveApplicationFields } from '@carz/shared';
import type { ApplicationView } from '../api/client.js';
import { AnimatedMark } from '../components/AnimatedMark.js';
import { Money } from '../components/Money.js';
import { Button, StatusPill, type PillTone } from '../components/ui.js';
import type { MarkKind } from '../components/StaticMark.js';
import { useLocale, useT, type Translate, type TranslationKey } from '../i18n/index.js';
import { formatDateTime, formatPercent } from '../lib/format.js';
import { publicReasons } from '../lib/publicReasons.js';

const OUTCOME_PRESENTATION: Record<DecisionOutcome, { mark: MarkKind; tone: PillTone }> = {
  approved: { mark: 'approved', tone: 'positive' },
  needs_review: { mark: 'review', tone: 'caution' },
  rejected: { mark: 'rejected', tone: 'negative' },
};

const SEVERITY_TONE: Record<string, string> = {
  blocking: 'border-negative/30 bg-negative-soft',
  warning: 'border-caution/30 bg-caution-soft',
  info: 'border-positive/30 bg-positive-soft',
};

function reasonText(reason: DecisionReason, t: Translate): string {
  const key = `reason.${reason.code}` as TranslationKey;
  const translated = t(key);
  return translated === key ? reason.message : translated;
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-3.5 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-base font-bold text-ink">{children}</p>
    </div>
  );
}

export function DecisionStep({
  view,
  onStartOver,
}: {
  view: ApplicationView;
  onStartOver: () => void;
}) {
  const t = useT();
  const { intlLocale } = useLocale();
  const [trailOpen, setTrailOpen] = useState(false);
  const { application, sensitive } = view;
  const decision = application.decision;

  if (!decision) {
    return (
      <div className="text-center">
        <AnimatedMark kind="review" className="mx-auto size-32" label={t('decision.awaitingLabel')} />
        <h2 className="mt-4 text-xl font-bold text-ink">{t('decision.incomplete.title')}</h2>
        <p className="mt-2 text-sm text-muted">
          {t('decision.incomplete.body', { reference: application.reference })}
        </p>
        <Button className="mt-6" variant="secondary" onClick={onStartOver}>
          {t('decision.startOver')}
        </Button>
      </div>
    );
  }

  const presentation = OUTCOME_PRESENTATION[decision.outcome];
  const attempts = application.verification?.attempts ?? [];
  const retried = attempts.filter((a) => a.attemptNumber > 1).length > 0;
  const title = t(`decision.${decision.outcome}.title`);

  return (
    <div>
      <div className="text-center">
        <AnimatedMark
          kind={presentation.mark}
          loop={decision.outcome === 'needs_review'}
          className="mx-auto size-32 sm:size-40"
          label={title}
        />

        <h2 className="mt-4 text-xl font-bold tracking-tight text-ink sm:text-2xl">{title}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
          {t(`decision.${decision.outcome}.lead`)}
        </p>

        <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5">
          <span className="text-xs text-muted">{t('decision.reference')}</span>
          <span className="font-mono text-sm font-bold text-ink" dir="ltr">
            {application.reference}
          </span>
        </p>
      </div>

      <ul className="mt-7 grid gap-2.5">
        {publicReasons(decision.reasons).map((reason) => (
          <li
            key={reason.category}
            className={`rounded-xl border px-4 py-3 ${SEVERITY_TONE[reason.severity] ?? SEVERITY_TONE.info}`}
          >
            <p className="text-sm leading-relaxed text-ink">
              {t(reason.messageKey as TranslationKey)}
            </p>
          </li>
        ))}
      </ul>

      {decision.degradedSources.length > 0 && (
        <p className="mt-4 rounded-xl border border-border bg-canvas px-4 py-3 text-xs leading-relaxed text-muted">
          {t(
            decision.degradedSources.length > 1
              ? 'decision.degradedMany'
              : 'decision.degradedOne',
          )}
        </p>
      )}

      {decision.outcome === 'needs_review' && (
        <div className="mt-4 rounded-xl border border-border bg-surface px-4 py-3.5">
          <h3 className="text-sm font-semibold text-ink">{t('decision.next.title')}</h3>
          <ol className="mt-2 grid list-inside list-decimal gap-1.5 text-sm text-muted">
            <li>{t('decision.next.1')}</li>
            <li>{t('decision.next.2', { email: application.email })}</li>
            <li>{t('decision.next.3')}</li>
          </ol>
        </div>
      )}

      {attempts.length > 0 && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setTrailOpen((open) => !open)}
            aria-expanded={trailOpen}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-start"
          >
            <span>
              <span className="text-sm font-semibold text-ink">{t('decision.technical')}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {attempts.length === 1
                  ? t('decision.technicalSummaryOne')
                  : t('decision.technicalSummary', { count: attempts.length })}
                {retried && t('decision.technicalRetry')}
              </span>
            </span>
            <span aria-hidden="true" className="text-faint">
              {trailOpen ? '−' : '+'}
            </span>
          </button>

          {trailOpen && (
            <div className="mt-2 grid gap-2">
              <div className="rounded-xl border border-border bg-surface px-4 py-3">
                <p className="text-xs font-semibold text-ink">{t('decision.codes')}</p>
                <ul className="mt-1.5 grid gap-1.5">
                  {decision.reasons.map((reason) => (
                    <li key={reason.code} className="text-xs">
                      <span
                        dir="ltr"
                        className="me-2 inline-block rounded-md border border-border bg-canvas px-2 py-0.5 font-mono text-[0.65rem] uppercase tracking-wider text-muted"
                      >
                        {reason.code}
                      </span>
                      <span className="text-muted">{reasonText(reason, t)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-faint">
                  {t('decision.policyLine', {
                    version: decision.policyVersion,
                    reference: application.reference,
                  })}
                </p>
              </div>

              {sensitive && <SensitiveFigures sensitive={sensitive} />}

              <div className="overflow-x-auto rounded-xl border border-border bg-surface">
                <table className="w-full min-w-120 text-start text-xs">
                  <thead className="border-b border-border text-muted">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-start font-medium">
                        {t('decision.trail.provider')}
                      </th>
                      <th scope="col" className="px-3 py-2 text-start font-medium">
                        {t('decision.trail.attempt')}
                      </th>
                      <th scope="col" className="px-3 py-2 text-start font-medium">
                        {t('decision.trail.outcome')}
                      </th>
                      <th scope="col" className="px-3 py-2 text-start font-medium">
                        {t('decision.trail.http')}
                      </th>
                      <th scope="col" className="px-3 py-2 text-start font-medium">
                        {t('decision.trail.latency')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {attempts.map((attempt, index) => (
                      <tr key={`${attempt.provider}-${attempt.attemptNumber}-${index}`}>
                        <td className="px-3 py-2 text-ink">{attempt.provider}</td>
                        <td className="px-3 py-2 text-muted" dir="ltr">
                          #{attempt.attemptNumber}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={
                              attempt.outcome === 'success' ? 'text-positive' : 'text-caution'
                            }
                          >
                            {attempt.errorClass ?? attempt.outcome}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-muted">{attempt.httpStatus ?? '—'}</td>
                        <td className="px-3 py-2 text-muted" dir="ltr">
                          {attempt.latencyMs} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        <p className="text-xs text-faint">
          {t('decision.decidedAt', { when: formatDateTime(intlLocale, decision.decidedAt) })}
        </p>
        <Button variant="secondary" onClick={onStartOver}>
          {t('decision.startOver')}
        </Button>
      </div>

      {decision.outcome === 'rejected' && (
        <p className="mt-4 text-xs leading-relaxed text-faint">
          {t('decision.appeal', { reference: application.reference })}
        </p>
      )}
    </div>
  );
}

function SensitiveFigures({ sensitive }: { sensitive: SensitiveApplicationFields }) {
  const t = useT();
  const { intlLocale } = useLocale();

  const hasFigures =
    sensitive.creditScore !== null ||
    sensitive.verifiedMonthlyIncomeSar !== null ||
    sensitive.debtToIncomeRatio !== null;

  if (!hasFigures) return null;

  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-3">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-xs font-semibold text-ink">{t('decision.figures.title')}</h3>
        <StatusPill tone="accent">🔒 {t('decision.figures.encrypted')}</StatusPill>
      </div>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Figure label={t('decision.figures.creditScore')}>
          {sensitive.creditScore !== null ? (
            <span dir="ltr">{sensitive.creditScore}</span>
          ) : (
            '—'
          )}
        </Figure>
        <Figure label={t('decision.figures.verifiedIncome')}>
          <Money amount={sensitive.verifiedMonthlyIncomeSar} />
        </Figure>
        <Figure label={t('decision.figures.commitments')}>
          <Money amount={sensitive.existingMonthlyObligationsSar} />
        </Figure>
        <Figure label={t('decision.figures.dti')}>
          <span dir="ltr">{formatPercent(intlLocale, sensitive.debtToIncomeRatio)}</span>
        </Figure>
      </div>
      <p className="mt-2 text-xs text-faint">{t('decision.figures.note')}</p>
    </div>
  );
}
