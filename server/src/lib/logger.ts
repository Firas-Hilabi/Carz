import { config } from '../config.js';

type Level = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const REDACTED_KEYS = new Set([
  'nationalid',
  'nid',
  'iqama',
  'dateofbirth',
  'dob',
  'password',
  'authorization',
  'cookie',
  'sealed',
  'ciphertext',
  'encryptedkey',
  'sessionkey',
  'privatekey',
  'creditscore',
  'monthlyincomesar',
  'declaredmonthlyincomesar',
  'verifiedmonthlyincomesar',
  'existingmonthlyobligationssar',
  'email',
  'phone',
]);

const MAX_DEPTH = 6;

function normaliseKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return '[truncated]';
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = REDACTED_KEYS.has(normaliseKey(key)) ? '[redacted]' : redact(val, depth + 1);
  }
  return out;
}

function write(level: Level, message: string, context?: Record<string, unknown>): void {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[config.LOG_LEVEL]) return;

  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(context ? (redact(context) as Record<string, unknown>) : {}),
  };

  const line = JSON.stringify(entry);
  if (level === 'error' || level === 'warn') {
    process.stderr.write(line + '\n');
  } else {
    process.stdout.write(line + '\n');
  }
}

export interface Logger {
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

function makeLogger(bindings: Record<string, unknown> = {}): Logger {
  const merge = (context?: Record<string, unknown>) => ({ ...bindings, ...context });
  return {
    debug: (m, c) => write('debug', m, merge(c)),
    info: (m, c) => write('info', m, merge(c)),
    warn: (m, c) => write('warn', m, merge(c)),
    error: (m, c) => write('error', m, merge(c)),
    child: (extra) => makeLogger({ ...bindings, ...extra }),
  };
}

export const logger = makeLogger();

export const __testing = { redact };
