import type { ApiError } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { AnimatedMark } from './AnimatedMark.js';
import { Button } from './ui.js';

export function ServiceDownNotice({
  error,
  onRetry,
  retrying,
}: {
  error: ApiError;
  onRetry: () => void;
  retrying?: boolean;
}) {
  const t = useT();

  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center sm:py-24">
      <AnimatedMark kind="offline" className="mx-auto size-32 sm:size-40" />

      <h1 className="mt-6 text-xl font-bold tracking-tight text-ink sm:text-2xl">
        {t('down.title')}
      </h1>

      <p className="mt-3 text-sm leading-relaxed text-muted">
        {error.code === 'NETWORK_UNAVAILABLE' ? t('down.network') : t('down.server')}
      </p>

      <p className="mt-4 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted">
        <strong className="font-semibold text-ink">{t('down.reassurance')}</strong>{' '}
        {t('down.reassuranceRest')}
      </p>

      <div className="mt-6">
        <Button onClick={onRetry} loading={retrying}>
          {t('down.retry')}
        </Button>
      </div>

      {error.correlationId && (
        <p className="mt-6 text-xs text-faint">
          {t('down.supportRef')}{' '}
          <code className="font-mono" dir="ltr">
            {error.correlationId}
          </code>
        </p>
      )}
    </div>
  );
}

export function ErrorBanner({
  title,
  message,
  onRetry,
  retryLabel,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-negative/30 bg-negative-soft px-4 py-3.5"
    >
      <p className="text-sm font-semibold text-negative">{title}</p>
      <p className="mt-1 text-sm text-ink/80">{message}</p>
      {onRetry && retryLabel && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2.5 text-sm font-semibold text-negative underline underline-offset-4"
        >
          {retryLabel}
        </button>
      )}
    </div>
  );
}
