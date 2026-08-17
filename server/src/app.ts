import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { applicationsRouter } from './routes/applications.js';
import { carsRouter } from './routes/cars.js';
import { cryptoRouter } from './routes/cryptoKeys.js';
import { healthRouter } from './routes/health.js';
import { mockGovRouter } from './routes/mockGov.js';

const WEB_DIST = fileURLToPath(new URL('../../web/dist', import.meta.url));
const OPENAPI_PATH = fileURLToPath(new URL('../docs/openapi.yaml', import.meta.url));

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );

  if (!config.isProduction) {
    app.use(cors({ origin: config.devCorsOrigins, credentials: false }));
  }

  app.use(express.json({ limit: '64kb' }));

  app.use(requestLogger);

  app.use('/api', healthRouter);
  app.use('/api', carsRouter);
  app.use('/api', cryptoRouter);
  app.use('/api', applicationsRouter);

  app.use('/mock-gov', mockGovRouter);

  mountApiDocs(app);

  if (existsSync(WEB_DIST)) {
    app.use(express.static(WEB_DIST, { index: false, maxAge: '1h' }));

    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/mock-gov')) {
        next();
        return;
      }
      res.sendFile('index.html', { root: WEB_DIST });
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

function mountApiDocs(app: Express): void {
  if (!config.apiDocsEnabled) return;
  if (!existsSync(OPENAPI_PATH)) {
    logger.warn('API docs enabled but openapi.yaml is missing — run npm run docs:openapi');
    return;
  }

  try {
    const spec = YAML.parse(readFileSync(OPENAPI_PATH, 'utf8'));
    app.use(
      '/api/docs',
      (_req: Request, res: Response, next: NextFunction) => {
        res.removeHeader('Content-Security-Policy');
        next();
      },
      swaggerUi.serve,
      swaggerUi.setup(spec, { customSiteTitle: 'Carz Lease API' }),
    );
    logger.info('API docs mounted at /api/docs');
  } catch (error) {
    logger.error('Failed to mount API docs', { error: error as Error });
  }
}

function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'debug';
    logger[level]('request', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs,
    });
  });
  next();
}

export { WEB_DIST };
