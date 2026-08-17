import type { ProviderName, VerificationSummary } from '@carz/shared';
import { AnimatedMark } from '../components/AnimatedMark.js';
import { ErrorBanner } from '../components/Notices.js';
import { StatusPill, type PillTone } from '../components/ui.js';
import { useLocale, useT, type Translate } from '../i18n/index.js';
import { formatSeconds } from '../lib/format.js';
import type { ApiError } from '../api/client.js';

type ProviderState = 'pending' | 'running' | 'verified' | 'attention' | 'unavailable';

const STATE_TONE: Record<ProviderState, PillTone> = {
  pending: 'neutral',
  running: 'accent',
  verified: 'positive',
  attention: 'caution',
  unavailable: 'caution',
};

function providerState(
  verification: VerificationSummary | null,
  provider: ProviderName,
  t: Translate,
): { state: ProviderState; detail: string } {
  const attempts = verification?.attempts.filter((a) => a.provider === provider) ?? [];
  const result = provider === 'identity' ? verification?.identity : verification?.credit;

  if (result) {
    switch (result.outcome) {
      case 'verified':
        return { state: 'verified', detail: t('verify.detail.matched') };
      case 'unavailable':
        return { state: 'unavailable', detail: t('verify.detail.unavailable') };
      case 'not_verified':
        return { state: 'attention', detail: t('verify.detail.noMatch') };
      default:
        return { state: 'attention', detail: t('verify.detail.partial') };
    }
  }

  if (attempts.length > 1) {
    return { state: 'running', detail: t('verify.detail.retrying') };
  }
  if (attempts.length === 1) return { state: 'running', detail: t('verify.detail.sent') };
  return { state: 'pending', detail: t('verify.detail.queued') };
}

interface VerifyingStepProps {
  verification: VerificationSummary | null;
  elapsedMs: number;
  takingLonger: boolean;
  error: ApiError | null;
  onRetry: () => void;
}

export function VerifyingStep({
  verification,
  elapsedMs,
  takingLonger,
  error,
  onRetry,
}: VerifyingStepProps) {
  const t = useT();
  const { intlLocale } = useLocale();

  const providers = [
    {
      key: 'identity' as const,
      label: t('verify.identity'),
      description: t('verify.identityDescription'),
    },
    {
      key: 'credit' as const,
      label: t('verify.credit'),
      description: t('verify.creditDescription'),
    },
  ];

  return (
    <div className="text-center">
      <AnimatedMark
        kind="scanning"
        className="mx-auto size-32 sm:size-40"
        label={t('verify.animationLabel')}
      />

      <h2 className="mt-4 text-xl font-bold tracking-tight text-ink sm:text-2xl">
        {t('verify.title')}
      </h2>
      <p className="mt-2 text-sm text-muted">{t('verify.subtitle')}</p>

      <ul className="mx-auto mt-6 grid max-w-md gap-2.5 text-start" aria-live="polite">
        {providers.map((provider) => {
          const { state, detail } = providerState(verification, provider.key, t);

          return (
            <li
              key={provider.key}
              className="rounded-xl border border-border bg-surface px-4 py-3.5"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-ink">{provider.label}</span>
                <StatusPill tone={STATE_TONE[state]}>
                  {state === 'running' && (
                    <span
                      aria-hidden="true"
                      className="size-2 animate-pulse rounded-full bg-current"
                    />
                  )}
                  {t(`verify.state.${state}`)}
                </StatusPill>
              </div>
              <p className="mt-1 text-xs text-muted">{detail}</p>
              <p className="mt-0.5 text-xs text-faint">{provider.description}</p>
            </li>
          );
        })}
      </ul>

      <p className="mt-4 font-mono text-xs text-faint" aria-hidden="true" dir="ltr">
        {formatSeconds(intlLocale, elapsedMs)}
      </p>

      {takingLonger && !error && (
        <p className="mx-auto mt-3 max-w-md rounded-xl border border-caution/30 bg-caution-soft px-4 py-3 text-sm text-caution">
          {t('verify.slow')}
        </p>
      )}

      {error && (
        <div className="mx-auto mt-5 max-w-md text-start">
          <ErrorBanner
            title={t('verify.lostTrack')}
            message={error.message}
            onRetry={onRetry}
            retryLabel={t('verify.checkAgain')}
          />
        </div>
      )}
    </div>
  );
}
