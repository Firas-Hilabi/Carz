import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  generateNonce,
  generateSessionKey,
  importPublicKey,
  open,
  seal,
  unwrapSessionKey,
  wrapSessionKey,
} from '@carz/shared';
import { ENVELOPE_MAX_AGE_MS, assertFreshEnvelope, __testing } from './keyring.js';
import { AppError } from '../lib/errors.js';

async function makeKeypair() {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['encrypt', 'decrypt'],
  );
  const publicJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey;
  return { privateKey: pair.privateKey, publicKey: await importPublicKey(publicJwk) };
}

describe('envelope encryption', () => {
  it('round-trips a payload through wrap, seal and open', async () => {
    const { privateKey, publicKey } = await makeKeypair();
    const sessionKey = await generateSessionKey();
    const wrapped = await wrapSessionKey(publicKey, sessionKey);

    const payload = { nationalId: '1023400015', dateOfBirth: '1990-01-01', amount: 12_500 };
    const sealed = await seal(sessionKey, 'k1', payload, wrapped);

    const serverKey = await unwrapSessionKey(privateKey, sealed.encryptedKey!);
    await expect(open(serverKey, sealed)).resolves.toEqual(payload);
  });

  it('does not leak the plaintext into the envelope', async () => {
    const { publicKey } = await makeKeypair();
    const sessionKey = await generateSessionKey();
    const wrapped = await wrapSessionKey(publicKey, sessionKey);

    const sealed = await seal(sessionKey, 'k1', { nationalId: '1023400015' }, wrapped);

    expect(JSON.stringify(sealed)).not.toContain('1023400015');
  });

  it('produces a different ciphertext each time, for the same plaintext', async () => {
    const sessionKey = await generateSessionKey();
    const payload = { nationalId: '1023400015' };

    const a = await seal(sessionKey, 'k1', payload);
    const b = await seal(sessionKey, 'k1', payload);

    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it('refuses a tampered ciphertext instead of decrypting to garbage', async () => {
    const sessionKey = await generateSessionKey();
    const sealed = await seal(sessionKey, 'k1', { nationalId: '1023400015' });

    const bytes = base64UrlToBytes(sealed.ciphertext);
    bytes[0] = bytes[0]! ^ 0xff;
    const tampered = { ...sealed, ciphertext: bytesToBase64Url(bytes) };

    await expect(open(sessionKey, tampered)).rejects.toThrow();
  });

  it('refuses a ciphertext opened with the wrong key', async () => {
    const sealed = await seal(await generateSessionKey(), 'k1', { secret: 'value' });
    const otherKey = await generateSessionKey();

    await expect(open(otherKey, sealed)).rejects.toThrow();
  });

  it('refuses an envelope whose IV was swapped', async () => {
    const sessionKey = await generateSessionKey();
    const a = await seal(sessionKey, 'k1', { value: 'one' });
    const b = await seal(sessionKey, 'k1', { value: 'two' });

    await expect(open(sessionKey, { iv: b.iv, ciphertext: a.ciphertext })).rejects.toThrow();
  });
});

describe('replay guard', () => {
  beforeEach(() => {
    __testing.seenNonces.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts a fresh, unseen envelope', () => {
    expect(() => assertFreshEnvelope(generateNonce(), Date.now())).not.toThrow();
  });

  it('rejects the same nonce twice — a captured body cannot be resubmitted', () => {
    const nonce = generateNonce();
    assertFreshEnvelope(nonce, Date.now());

    expect(() => assertFreshEnvelope(nonce, Date.now())).toThrowError(AppError);
  });

  it('rejects an envelope older than the window even with an unseen nonce', () => {
    const issuedAt = Date.now() - ENVELOPE_MAX_AGE_MS - 1_000;

    expect(() => assertFreshEnvelope(generateNonce(), issuedAt)).toThrowError(
      /already been submitted/i,
    );
  });

  it('accepts an envelope right at the edge of the window', () => {
    const issuedAt = Date.now() - ENVELOPE_MAX_AGE_MS + 1_000;

    expect(() => assertFreshEnvelope(generateNonce(), issuedAt)).not.toThrow();
  });

  it('tolerates modest clock skew but rejects an envelope from the far future', () => {
    expect(() => assertFreshEnvelope(generateNonce(), Date.now() + 10_000)).not.toThrow();
    expect(() => assertFreshEnvelope(generateNonce(), Date.now() + 120_000)).toThrow();
  });

  it('reports a replay with the documented error code', () => {
    const nonce = generateNonce();
    assertFreshEnvelope(nonce, Date.now());

    try {
      assertFreshEnvelope(nonce, Date.now());
      expect.unreachable('expected a replay rejection');
    } catch (error) {
      expect((error as AppError).code).toBe('SEALED_PAYLOAD_REPLAY');
      expect((error as AppError).status).toBe(409);
    }
  });
});
