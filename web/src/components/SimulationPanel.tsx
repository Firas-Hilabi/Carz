import { useEffect, useState } from 'react';
import type { ScenarioSample } from '@carz/shared';
import { api, type SimulationState } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { StatusPill, type PillTone } from './ui.js';

const CATEGORY_TONE: Record<ScenarioSample['category'], PillTone> = {
  happy: 'positive',
  rejection: 'negative',
  ambiguity: 'caution',
  failure: 'accent',
};

export function SimulationPanel({
  onPickScenario,
}: {
  onPickScenario: (scenario: ScenarioSample) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [scenarios, setScenarios] = useState<ScenarioSample[]>([]);
  const [state, setState] = useState<SimulationState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || scenarios.length > 0) return;
    void api
      .getSimulation()
      .then((result) => {
        setScenarios(result.scenarios);
        setState(result.state);
      })
      .catch(() => undefined);
  }, [open, scenarios.length]);

  const toggleOutage = async () => {
    if (!state) return;
    setBusy(true);
    try {
      const result = await api.setSimulation({ forceOutage: !state.forceOutage });
      setState(result.state);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="mt-10 rounded-2xl border border-dashed border-border-strong bg-surface/60">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start sm:px-5"
      >
        <span>
          <span className="text-sm font-semibold text-ink">{t('sim.title')}</span>
          <span className="mt-0.5 block text-xs text-muted">{t('sim.subtitle')}</span>
        </span>
        <span aria-hidden="true" className="text-faint">
          {open ? '−' : '+'}
        </span>
      </button>

      {open && (
        <div className="border-t border-border px-4 py-4 sm:px-5">
          <p className="text-xs leading-relaxed text-muted">{t('sim.explain')}</p>

          {state && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-canvas px-3.5 py-3">
              <span className="text-xs font-medium text-muted">
                {t('sim.providerStatus')}{' '}
                <StatusPill tone={state.forceOutage ? 'negative' : 'positive'}>
                  {state.forceOutage ? t('sim.forcedOutage') : t('sim.healthy')}
                </StatusPill>
              </span>
              <button
                type="button"
                onClick={() => void toggleOutage()}
                disabled={busy}
                className="ms-auto rounded-lg border border-border-strong px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
              >
                {state.forceOutage ? t('sim.restore') : t('sim.takeDown')}
              </button>
            </div>
          )}

          <ul className="mt-4 grid gap-2">
            {scenarios.map((scenario) => (
              <li key={scenario.code}>
                <button
                  type="button"
                  onClick={() => {
                    onPickScenario(scenario);
                    setOpen(false);
                  }}
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-3 text-start transition-colors hover:border-accent"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">{scenario.title}</span>
                    <StatusPill tone={CATEGORY_TONE[scenario.category]}>
                      {t(`sim.outcome.${scenario.expected}`)}
                    </StatusPill>
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted">
                    {scenario.behaviour}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-faint">
                    <span className="font-mono" dir="ltr">{scenario.sampleNationalId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{scenario.applicant.fullName}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
