import { Router, type Request, type Response } from 'express';
import {
  SCENARIOS,
  creditProviderRequestSchema,
  identityProviderRequestSchema,
  mockControlSchema,
  scenarioCodeFromNationalId,
  scenarioSamples,
} from '@carz/shared';
import { config } from '../config.js';
import { logger } from '../lib/logger.js';

interface MockState {
  mode: 'scenario' | 'random';
  forceOutage: boolean;
  extraLatencyMs: number;
}

const state: MockState = {
  mode: config.GOV_MOCK_MODE,
  forceOutage: false,
  extraLatencyMs: 0,
};

const attemptCounters = new Map<string, number>();

function nextAttempt(key: string): number {
  const next = (attemptCounters.get(key) ?? 0) + 1;
  attemptCounters.set(key, next);
  return next;
}

function resetAttempts(key: string): void {
  attemptCounters.delete(key);
}

function delay(ms: number, res: Response): Promise<void> {
  if (ms <= 0) return Promise.resolve();

  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    res.once('close', () => {
      if (!res.writableEnded) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

function isoDaysFromNow(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

const WEIGHTED_RANDOM_POOL: string[] = [
  ...Array(10).fill('0001'),
  ...Array(3).fill('0003'),
  ...Array(2).fill('0011'),
  ...Array(2).fill('0006'),
  '0002',
  '0004',
  '0005',
  '0007',
  '0008',
  '0009',
  '0010',
  '0012',
];

function resolveScenario(nationalId: string): string {
  if (state.mode === 'random') {
    const index = Math.floor(Math.random() * WEIGHTED_RANDOM_POOL.length);
    return WEIGHTED_RANDOM_POOL[index] ?? '0001';
  }
  return scenarioCodeFromNationalId(nationalId);
}

function baselineLatency(): number {
  return 150 + Math.floor(Math.random() * 450);
}

export const mockGovRouter: Router = Router();

mockGovRouter.post('/identity/verify', async (req: Request, res: Response) => {
  const parsed = identityProviderRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_REQUEST', detail: parsed.error.issues });
    return;
  }

  const { nationalId } = parsed.data;
  const scenario = resolveScenario(nationalId);
  const key = `identity:${nationalId}`;

  if (state.forceOutage) {
    await delay(state.extraLatencyMs, res);
    res.status(503).json({ error: 'SERVICE_UNAVAILABLE', detail: 'Forced outage (simulation)' });
    return;
  }

  switch (scenario) {
    case '0004':
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(503).json({ error: 'SERVICE_UNAVAILABLE', detail: 'Register is offline' });
      return;

    case '0005':
      await delay(15_000, res);
      res.status(200).json(identityPayload({ nameMatchScore: 0.99 }));
      return;

    case '0006':
      await delay(2_000 + state.extraLatencyMs, res);
      res.status(200).json(identityPayload({ nameMatchScore: 0.97 }));
      return;

    case '0007':
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(200).json({
        status: 'PROBABLY_FINE',
        nameMatchScore: 'high',
        recordId: 'REG-8891',
      });
      return;

    case '0008': {
      const attempt = nextAttempt(key);
      await delay(baselineLatency() + state.extraLatencyMs, res);
      if (attempt <= 2) {
        res.status(500).json({ error: 'INTERNAL', detail: `Transient failure (attempt ${attempt})` });
        return;
      }
      resetAttempts(key);
      res.status(200).json(identityPayload({ nameMatchScore: 0.96 }));
      return;
    }

    case '0002':
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(200).json(identityPayload({ status: 'not_verified', nameMatchScore: 0.12 }));
      return;

    case '0003':
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(200).json(identityPayload({ nameMatchScore: 0.71 }));
      return;

    case '0010':
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(200).json(identityPayload({ nameMatchScore: 0.98, expiryDays: -180 }));
      return;

    default:
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(200).json(identityPayload({ nameMatchScore: 0.98 }));
  }
});

function identityPayload(options: {
  status?: 'verified' | 'not_verified' | 'ambiguous';
  nameMatchScore: number;
  expiryDays?: number;
}) {
  return {
    status: options.status ?? 'verified',
    nameMatchScore: options.nameMatchScore,
    dobMatch: true,
    idExpiryDate: isoDaysFromNow(options.expiryDays ?? 5 * 365),
    recordId: `REG-${Math.floor(Math.random() * 100_000)}`,
  };
}

mockGovRouter.post('/credit/check', async (req: Request, res: Response) => {
  const parsed = creditProviderRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_REQUEST', detail: parsed.error.issues });
    return;
  }

  const { nationalId } = parsed.data;
  const scenario = resolveScenario(nationalId);

  if (state.forceOutage) {
    await delay(state.extraLatencyMs, res);
    res.status(503).json({ error: 'SERVICE_UNAVAILABLE', detail: 'Forced outage (simulation)' });
    return;
  }

  switch (scenario) {
    case '0009':
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(503).json({ error: 'SERVICE_UNAVAILABLE', detail: 'Bureau is offline' });
      return;

    case '0011':
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(200).json(creditPayload({ creditScore: 620, income: 15_000, obligations: 2_000 }));
      return;

    case '0012':
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(200).json(creditPayload({ creditScore: 700, income: 9_000, obligations: 4_200 }));
      return;

    case '0002':
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(200).json({
        bureauStatus: 'no_record',
        creditScore: null,
        monthlyIncomeSar: null,
        existingMonthlyObligationsSar: null,
        reportId: `RPT-${Math.floor(Math.random() * 100_000)}`,
      });
      return;

    default:
      await delay(baselineLatency() + state.extraLatencyMs, res);
      res.status(200).json(creditPayload({ creditScore: 720, income: 25_000, obligations: 1_500 }));
  }
});

function creditPayload(options: { creditScore: number; income: number; obligations: number }) {
  return {
    bureauStatus: 'ok',
    creditScore: options.creditScore,
    monthlyIncomeSar: options.income,
    existingMonthlyObligationsSar: options.obligations,
    reportId: `RPT-${Math.floor(Math.random() * 100_000)}`,
  };
}

mockGovRouter.get('/_control', (_req: Request, res: Response) => {
  res.json({ state, scenarios: scenarioSamples() });
});

mockGovRouter.post('/_control', (req: Request, res: Response) => {
  const parsed = mockControlSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'INVALID_REQUEST', detail: parsed.error.issues });
    return;
  }

  if (parsed.data.mode !== undefined) state.mode = parsed.data.mode;
  if (parsed.data.forceOutage !== undefined) state.forceOutage = parsed.data.forceOutage;
  if (parsed.data.extraLatencyMs !== undefined) state.extraLatencyMs = parsed.data.extraLatencyMs;

  attemptCounters.clear();
  logger.info('Mock government simulation controls updated', { ...state });
  res.json({ state, scenarios: scenarioSamples() });
});

export const mockScenarioCount = SCENARIOS.length;
