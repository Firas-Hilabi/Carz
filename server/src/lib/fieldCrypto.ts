import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { logger } from './logger.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;

function loadKey(name: string, value: string): Buffer {
  if (!value) {
    const generated = randomBytes(KEY_LENGTH);
    logger.warn(
      `${name} is not set — generated an ephemeral key for this process. ` +
        'Rows written now will be unreadable after a restart.',
    );
    return generated;
  }

  const key = Buffer.from(value, 'base64');
  if (key.length !== KEY_LENGTH) {
    throw new Error(`${name} must be ${KEY_LENGTH} bytes of base64 (got ${key.length})`);
  }
  return key;
}

const encryptionKey = loadKey('DATA_ENCRYPTION_KEY', config.DATA_ENCRYPTION_KEY);
const indexKey = loadKey('DATA_INDEX_HMAC_KEY', config.DATA_INDEX_HMAC_KEY);

export function encryptField(plaintext: string): Buffer {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptField(stored: Buffer): string {
  if (stored.length < IV_LENGTH + TAG_LENGTH) {
    throw new Error('Encrypted field is truncated');
  }

  const iv = stored.subarray(0, IV_LENGTH);
  const tag = stored.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = stored.subarray(IV_LENGTH + TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, encryptionKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function blindIndex(value: string): string {
  return createHmac('sha256', indexKey).update(value.trim()).digest('hex');
}

export function blindIndexMatches(value: string, storedIndex: string): boolean {
  const computed = Buffer.from(blindIndex(value), 'hex');
  const stored = Buffer.from(storedIndex, 'hex');
  if (computed.length !== stored.length) return false;
  return timingSafeEqual(computed, stored);
}

export function hashIpAddress(ip: string): string {
  return createHmac('sha256', indexKey).update(`ip:${ip}`).digest('hex');
}
