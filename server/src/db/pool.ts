import mysql from 'mysql2/promise';
import type { Pool, PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { config } from '../config.js';
import { AppError, isDatabaseConnectionError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

let pool: Pool | null = null;
let healthy = false;
let lastError: string | null = null;

export function createPool(): Pool {
  if (pool) return pool;

  pool = mysql.createPool({
    host: config.MYSQL_HOST,
    port: config.MYSQL_PORT,
    user: config.MYSQL_USER,
    password: config.MYSQL_PASSWORD,
    database: config.MYSQL_DATABASE,
    waitForConnections: true,
    connectionLimit: config.MYSQL_CONNECTION_LIMIT,
    queueLimit: 50,
    connectTimeout: 5_000,
    decimalNumbers: true,
    timezone: 'Z',
    namedPlaceholders: false,
  });

  return pool;
}

export function getPool(): Pool {
  if (!pool) return createPool();
  return pool;
}

export function isDatabaseHealthy(): boolean {
  return healthy;
}

export function databaseError(): string | null {
  return lastError;
}

export async function pingDatabase(): Promise<boolean> {
  try {
    const connection = await getPool().getConnection();
    try {
      await connection.ping();
      healthy = true;
      lastError = null;
      return true;
    } finally {
      connection.release();
    }
  } catch (error) {
    healthy = false;
    lastError = (error as Error).message;
    return false;
  }
}

export type SqlParam = string | number | boolean | Date | Buffer | null;

export async function query<T extends RowDataPacket[]>(
  sql: string,
  params: SqlParam[] = [],
): Promise<T> {
  try {
    const [rows] = await getPool().execute<T>(sql, params);
    healthy = true;
    return rows;
  } catch (error) {
    throw translate(error);
  }
}

export async function execute(sql: string, params: SqlParam[] = []): Promise<ResultSetHeader> {
  try {
    const [result] = await getPool().execute<ResultSetHeader>(sql, params);
    healthy = true;
    return result;
  } catch (error) {
    throw translate(error);
  }
}

export async function transaction<T>(fn: (cx: PoolConnection) => Promise<T>): Promise<T> {
  let connection: PoolConnection;
  try {
    connection = await getPool().getConnection();
  } catch (error) {
    throw translate(error);
  }

  try {
    await connection.beginTransaction();
    const result = await fn(connection);
    await connection.commit();
    healthy = true;
    return result;
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw translate(error);
  } finally {
    connection.release();
  }
}

function translate(error: unknown): unknown {
  if (isDatabaseConnectionError(error)) {
    healthy = false;
    lastError = (error as Error).message;
    logger.error('Database connection failure', { error: error as Error });
    return new AppError('DB_UNAVAILABLE', { internal: (error as Error).message });
  }
  return error;
}

export async function closePool(): Promise<void> {
  if (!pool) return;
  await pool.end().catch(() => undefined);
  pool = null;
  healthy = false;
}

export type { PoolConnection, RowDataPacket, ResultSetHeader };
