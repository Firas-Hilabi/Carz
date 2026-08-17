import { useEffect, useRef, useState } from 'react';
import { ApiError, api, type ApplicationView } from '../api/client.js';

export interface PollingState {
  view: ApplicationView | null;
  elapsedMs: number;
  error: ApiError | null;
  takingLonger: boolean;
}

const POLL_INTERVAL_MS = 700;
const SLOW_THRESHOLD_MS = 3_000;
const GIVE_UP_MS = 45_000;

export function useApplicationPolling(
  applicationId: string | null,
  enabled: boolean,
): PollingState {
  const [view, setView] = useState<ApplicationView | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    if (!applicationId || !enabled) return;

    let cancelled = false;
    const controller = new AbortController();
    startedAtRef.current = Date.now();
    setElapsedMs(0);
    setError(null);

    let consecutiveFailures = 0;

    const tick = window.setInterval(() => {
      if (!cancelled) setElapsedMs(Date.now() - startedAtRef.current);
    }, 100);

    const poll = async () => {
      try {
        const next = await api.getApplication(applicationId, controller.signal);
        if (cancelled) return;

        consecutiveFailures = 0;
        setView(next);
        setError(null);

        const settled =
          next.application.decision !== null ||
          next.application.status === 'decided' ||
          next.application.status === 'failed';

        if (settled) {
          stop();
          return;
        }

        if (Date.now() - startedAtRef.current > GIVE_UP_MS) {
          setError(
            new ApiError(
              'VERIFICATION_STALLED',
              'This is taking much longer than expected. Your reference number is safe — please check back shortly.',
              0,
              true,
            ),
          );
          stop();
        }
      } catch (caught) {
        if (cancelled || (caught as Error).name === 'AbortError') return;

        consecutiveFailures += 1;
        if (consecutiveFailures >= 4 || (caught as ApiError).isServiceDown) {
          setError(caught as ApiError);
          stop();
        }
      }
    };

    const interval = window.setInterval(() => void poll(), POLL_INTERVAL_MS);
    void poll();

    function stop() {
      window.clearInterval(interval);
      window.clearInterval(tick);
    }

    return () => {
      cancelled = true;
      controller.abort();
      stop();
    };
  }, [applicationId, enabled]);

  return {
    view,
    elapsedMs,
    error,
    takingLonger: elapsedMs > SLOW_THRESHOLD_MS,
  };
}
