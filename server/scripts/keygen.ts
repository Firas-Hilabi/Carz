import { randomBytes } from 'node:crypto';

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

const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey));

process.stdout.write(
  [
    '',
    '# ---------------------------------------------------------------------',
    '# Copy these into .env. Treat them the way you would a database password.',
    '# ---------------------------------------------------------------------',
    '',
    '# Transport keypair — clients wrap their AES session key to this.',
    '# Rotating it is safe: in-flight clients get SESSION_KEY_UNKNOWN and',
    '# transparently re-fetch the new public key.',
    `CRYPTO_PRIVATE_KEY_PKCS8=${pkcs8.toString('base64')}`,
    '',
    '# Encrypts the National ID at rest (AES-256-GCM).',
    '# LOSING THIS MAKES EVERY STORED NATIONAL ID UNRECOVERABLE. Rotating it',
    '# requires re-encrypting existing rows; there is no migration for that here.',
    `DATA_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`,
    '',
    '# Keyed blind index for looking up an application by National ID without',
    '# decrypting. Kept separate from the encryption key on purpose: compromise',
    '# of one should not hand over the other.',
    `DATA_INDEX_HMAC_KEY=${randomBytes(32).toString('base64')}`,
    '',
    '# In production these belong in a KMS or secrets manager, not a file.',
    '',
  ].join('\n'),
);
