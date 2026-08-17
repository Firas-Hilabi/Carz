import {
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToUtf8,
  utf8ToBytes,
} from './base64.js';
import type { SealedPayload } from '../types.js';

const RSA_ALG = { name: 'RSA-OAEP', hash: 'SHA-256' } as const;
const AES_ALG = 'AES-GCM' as const;
const IV_BYTES = 12;

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) {
    throw new Error(
      'WebCrypto is unavailable. The browser must be on a secure origin (https or localhost), ' +
        'and Node must be 20 or newer.',
    );
  }
  return c.subtle;
}

export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function generateNonce(): string {
  return bytesToBase64Url(randomBytes(16));
}

export async function importPublicKey(jwk: JsonWebKey): Promise<CryptoKey> {
  return subtle().importKey('jwk', jwk, RSA_ALG, false, ['encrypt']);
}

export async function importPrivateKey(pkcs8: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey('pkcs8', toArrayBuffer(pkcs8), RSA_ALG, false, ['decrypt']);
}

export async function generateSessionKey(): Promise<CryptoKey> {
  return subtle().generateKey({ name: AES_ALG, length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function exportSessionKey(key: CryptoKey): Promise<string> {
  const raw = new Uint8Array(await subtle().exportKey('raw', key));
  return bytesToBase64Url(raw);
}

export async function importSessionKey(rawBase64Url: string): Promise<CryptoKey> {
  const raw = base64UrlToBytes(rawBase64Url);
  return subtle().importKey('raw', toArrayBuffer(raw), AES_ALG, true, ['encrypt', 'decrypt']);
}

export async function wrapSessionKey(
  publicKey: CryptoKey,
  sessionKey: CryptoKey,
): Promise<string> {
  const raw = await subtle().exportKey('raw', sessionKey);
  const wrapped = await subtle().encrypt(RSA_ALG, publicKey, raw);
  return bytesToBase64Url(new Uint8Array(wrapped));
}

export async function unwrapSessionKey(
  privateKey: CryptoKey,
  wrappedBase64Url: string,
): Promise<CryptoKey> {
  const wrapped = base64UrlToBytes(wrappedBase64Url);
  const raw = await subtle().decrypt(RSA_ALG, privateKey, toArrayBuffer(wrapped));
  return subtle().importKey('raw', raw, AES_ALG, true, ['encrypt', 'decrypt']);
}

export async function seal(
  sessionKey: CryptoKey,
  keyId: string,
  payload: unknown,
  wrappedKey?: string,
): Promise<SealedPayload> {
  const iv = randomBytes(IV_BYTES);
  const plaintext = utf8ToBytes(JSON.stringify(payload));
  const ciphertext = await subtle().encrypt(
    { name: AES_ALG, iv: toArrayBuffer(iv) },
    sessionKey,
    toArrayBuffer(plaintext),
  );

  return {
    keyId,
    ...(wrappedKey ? { encryptedKey: wrappedKey } : {}),
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)),
  };
}

export async function open<T = unknown>(
  sessionKey: CryptoKey,
  sealed: Pick<SealedPayload, 'iv' | 'ciphertext'>,
): Promise<T> {
  const iv = base64UrlToBytes(sealed.iv);
  const ciphertext = base64UrlToBytes(sealed.ciphertext);
  const plaintext = await subtle().decrypt(
    { name: AES_ALG, iv: toArrayBuffer(iv) },
    sessionKey,
    toArrayBuffer(ciphertext),
  );
  return JSON.parse(bytesToUtf8(new Uint8Array(plaintext))) as T;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
