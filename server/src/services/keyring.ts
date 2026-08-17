import { createHash, randomBytes } from 'node:crypto';
import { seal, unwrapSessionKey as unwrapWithPrivateKey } from '@carz/shared';
import type { PublicKeyResponse, SealedPayload } from '@carz/shared';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

const SESSION_TTL_MS = 30 * 60 * 1000;
const NONCE_TTL_MS = 5 * 60 * 1000;
const MAX_TRACKED_NONCES = 10_000;
export const ENVELOPE_MAX_AGE_MS = 2 * 60 * 1000;

interface SessionEntry {
  key: CryptoKey;
  expiresAt: number;
}

let privateKey: CryptoKey | null = null;
let publicJwk: JsonWebKey | null = null;
let keyId = '';

const sessions = new Map<string, SessionEntry>();
const seenNonces = new Map<string, number>();

function deriveKeyId(jwk: JsonWebKey): string {
  return createHash('sha256').update(String(jwk.n)).digest('base64url').slice(0, 16);
}

export async function initKeyring(): Promise<void> {
  if (config.CRYPTO_PRIVATE_KEY_PKCS8) {
    const pkcs8 = Buffer.from(config.CRYPTO_PRIVATE_KEY_PKCS8, 'base64');
    privateKey = await crypto.subtle.importKey(
      'pkcs8',
      pkcs8.buffer.slice(pkcs8.byteOffset, pkcs8.byteOffset + pkcs8.byteLength) as ArrayBuffer,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      true,
      ['decrypt'],
    );
    const privJwk = (await crypto.subtle.exportKey('jwk', privateKey)) as JsonWebKey;
    publicJwk = { kty: privJwk.kty, n: privJwk.n, e: privJwk.e, alg: 'RSA-OAEP-256', ext: true };
    keyId = deriveKeyId(publicJwk);
    logger.info('Loaded transport keypair from configuration', { keyId });
    return;
  }

  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt'],
  );

  privateKey = pair.privateKey;
  publicJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  keyId = deriveKeyId(publicJwk);
  logger.warn('Generated an ephemeral transport keypair — set CRYPTO_PRIVATE_KEY_PKCS8 for a stable one', {
    keyId,
  });
}

export function publicKeyResponse(): PublicKeyResponse {
  if (!publicJwk) throw new AppError('INTERNAL_ERROR', { internal: 'Keyring not initialised' });
  return {
    keyId,
    alg: 'RSA-OAEP-256',
    publicJwk,
    maxAgeSeconds: 300,
  };
}

export function currentKeyId(): string {
  return keyId;
}

export async function unwrapClientKey(wrapped: string): Promise<CryptoKey> {
  if (!privateKey) throw new AppError('INTERNAL_ERROR', { internal: 'Keyring not initialised' });
  try {
    return await unwrapWithPrivateKey(privateKey, wrapped);
  } catch (error) {
    throw new AppError('SEALED_PAYLOAD_INVALID', {
      internal: `Session key unwrap failed: ${(error as Error).message}`,
    });
  }
}

export function rememberSessionKey(applicationId: string, key: CryptoKey): void {
  sweepSessions();
  sessions.set(applicationId, { key, expiresAt: Date.now() + SESSION_TTL_MS });
}

export function lookupSessionKey(applicationId: string): CryptoKey | null {
  const entry = sessions.get(applicationId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(applicationId);
    return null;
  }
  return entry.key;
}

export async function sealForSession(
  applicationId: string,
  payload: unknown,
): Promise<SealedPayload | null> {
  const key = lookupSessionKey(applicationId);
  if (!key) return null;
  return seal(key, keyId, payload);
}

function sweepSessions(): void {
  const now = Date.now();
  for (const [id, entry] of sessions) {
    if (entry.expiresAt <= now) sessions.delete(id);
  }
}

export function assertFreshEnvelope(nonce: string, issuedAt: number): void {
  const now = Date.now();
  sweepNonces(now);

  const age = now - issuedAt;
  if (age > ENVELOPE_MAX_AGE_MS) {
    throw new AppError('SEALED_PAYLOAD_REPLAY', {
      internal: `Envelope is ${Math.round(age / 1000)}s old`,
    });
  }
  if (age < -30_000) {
    throw new AppError('SEALED_PAYLOAD_REPLAY', { internal: 'Envelope issued in the future' });
  }
  if (seenNonces.has(nonce)) {
    throw new AppError('SEALED_PAYLOAD_REPLAY', { internal: 'Nonce already used' });
  }

  seenNonces.set(nonce, now + NONCE_TTL_MS);
}

function sweepNonces(now: number): void {
  if (seenNonces.size < MAX_TRACKED_NONCES) {
    for (const [nonce, expiresAt] of seenNonces) {
      if (expiresAt <= now) seenNonces.delete(nonce);
    }
    return;
  }
  const excess = seenNonces.size - MAX_TRACKED_NONCES + 1;
  let dropped = 0;
  for (const nonce of seenNonces.keys()) {
    seenNonces.delete(nonce);
    if (++dropped >= excess) break;
  }
}

export function generateServerNonce(): string {
  return randomBytes(16).toString('base64url');
}

export const __testing = { sessions, seenNonces };
