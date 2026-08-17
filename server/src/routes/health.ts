import { Router, type Request, type Response } from 'express';
import type { HealthResponse } from '@carz/shared';
import { config } from '../config.js';
import { databaseError, isDatabaseHealthy, pingDatabase } from '../db/pool.js';
import { breakerStates } from '../services/govClient.js';

export const healthRouter: Router = Router();

healthRouter.get('/health', async (_req: Request, res: Response) => {
  const dbUp = await pingDatabase();
  const gov = breakerStates();
  const govDegraded = Object.values(gov).some((state) => state !== 'closed');

  const body: HealthResponse = {
    status: dbUp && !govDegraded ? 'ok' : 'degraded',
    db: dbUp ? 'up' : 'down',
    gov,
    uptimeSeconds: Math.round(process.uptime()),
    version: config.version,
  };

  res.status(dbUp ? 200 : 503).json(
    dbUp ? body : { ...body, dbError: databaseError() },
  );
});

healthRouter.get('/health/live', (_req: Request, res: Response) => {
  res.json({ status: 'alive', db: isDatabaseHealthy() ? 'up' : 'down' });
});
