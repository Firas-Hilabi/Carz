import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getPool } from './pool.js';
import { logger } from '../lib/logger.js';

const STATEMENT_SEPARATOR = /^\s*--\s*@@\s*$/m;

async function readSchema(): Promise<string> {
  const path = fileURLToPath(new URL('./schema.sql', import.meta.url));
  return readFile(path, 'utf8');
}

export async function migrate(): Promise<void> {
  const sql = await readSchema();
  const statements = sql
    .split(STATEMENT_SEPARATOR)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.split('\n').every((line) => line.trim().startsWith('--')));

  const pool = getPool();
  for (const [index, statement] of statements.entries()) {
    try {
      await pool.query(statement);
    } catch (error) {
      throw new Error(
        `Migration statement ${index + 1} failed: ${(error as Error).message}\n` +
          statement.slice(0, 200),
      );
    }
  }

  logger.info('Schema is up to date', { statements: statements.length });
}
