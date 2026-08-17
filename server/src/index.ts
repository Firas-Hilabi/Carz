import { createApp } from './app.js';
import { config } from './config.js';
import { closePool, createPool, pingDatabase } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';
import { logger } from './lib/logger.js';
import { reapStaleVerifications } from './repo/verifications.js';
import { initKeyring } from './services/keyring.js';

async function prepareDatabase(): Promise<void> {
  createPool();

  if (!(await pingDatabase())) {
    logger.error(
      'Database is unreachable at boot. The API will start and report DB_UNAVAILABLE ' +
        'on data routes until it recovers.',
    );
    return;
  }

  try {
    await migrate();
    await seed();
    await reapStaleVerifications();
  } catch (error) {
    logger.error('Database preparation failed; continuing in degraded mode', {
      error: error as Error,
    });
  }
}

async function main(): Promise<void> {
  await initKeyring();
  await prepareDatabase();

  const app = createApp();
  const server = app.listen(config.PORT, () => {
    logger.info('Carz lease API listening', {
      port: config.PORT,
      env: config.NODE_ENV,
      docs: config.apiDocsEnabled ? `http://localhost:${config.PORT}/api/docs` : 'disabled',
      mockMode: config.GOV_MOCK_MODE,
    });
  });

  const shutdown = (signal: string) => {
    logger.info('Shutting down', { signal });
    server.close(() => {
      void closePool().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { error: reason as Error });
  });
}

main().catch((error) => {
  logger.error('Fatal error during startup', { error: error as Error });
  process.exit(1);
});
