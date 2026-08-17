import type { NextFunction, Request, Response } from 'express';
import { open, sealedApplicantFieldsSchema, sealedPayloadSchema } from '@carz/shared';
import { AppError } from '../lib/errors.js';
import {
  assertFreshEnvelope,
  currentKeyId,
  unwrapClientKey,
} from '../services/keyring.js';

declare module 'express-serve-static-core' {
  interface Request {
    sessionKey?: CryptoKey;
    sealedFields?: {
      nationalId: string;
      dateOfBirth: string;
      declaredMonthlyIncomeSar: number;
    };
  }
}

export async function unsealApplicantFields(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = req.body as Record<string, unknown> | undefined;
    const envelope = sealedPayloadSchema.safeParse(body?.sealed);

    if (!envelope.success) {
      throw new AppError('SEALED_PAYLOAD_REQUIRED', {
        internal: 'Request body has no valid `sealed` envelope',
      });
    }

    if (!envelope.data.encryptedKey) {
      throw new AppError('SEALED_PAYLOAD_INVALID', {
        internal: 'Envelope is missing the wrapped session key',
      });
    }

    if (envelope.data.keyId !== currentKeyId()) {
      throw new AppError('SESSION_KEY_UNKNOWN', {
        internal: `Envelope sealed to key ${envelope.data.keyId}, current key is ${currentKeyId()}`,
      });
    }

    const sessionKey = await unwrapClientKey(envelope.data.encryptedKey);

    let plaintext: unknown;
    try {
      plaintext = await open(sessionKey, envelope.data);
    } catch (error) {
      throw new AppError('SEALED_PAYLOAD_INVALID', {
        internal: `Envelope failed to decrypt: ${(error as Error).message}`,
      });
    }

    const fields = sealedApplicantFieldsSchema.safeParse(plaintext);
    if (!fields.success) {
      throw new AppError('SEALED_PAYLOAD_INVALID', {
        details: fields.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
        internal: 'Decrypted payload failed schema validation',
      });
    }

    assertFreshEnvelope(fields.data.nonce, fields.data.issuedAt);

    req.sessionKey = sessionKey;
    req.sealedFields = {
      nationalId: fields.data.nationalId,
      dateOfBirth: fields.data.dateOfBirth,
      declaredMonthlyIncomeSar: fields.data.declaredMonthlyIncomeSar,
    };

    next();
  } catch (error) {
    next(error);
  }
}

export async function attachSessionKeyFromHeader(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.get('x-session-key');
  if (!header) {
    next();
    return;
  }

  try {
    req.sessionKey = await unwrapClientKey(header);
  } catch {
  }
  next();
}
