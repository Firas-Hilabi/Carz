import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { createApplicationSchema, seal } from '@carz/shared';
import type {
  ApplicationResponse,
  ApplicationSummary,
  SensitiveApplicationFields,
} from '@carz/shared';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import {
  createApplication,
  findApplicationById,
  findDecisionByApplication,
} from '../repo/applications.js';
import { findCarById, findLeaseOption } from '../repo/cars.js';
import { findLatestVerification } from '../repo/verifications.js';
import { currentKeyId, rememberSessionKey } from '../services/keyring.js';
import { sensitiveFactsFrom, startVerification } from '../services/verification.js';
import { attachSessionKeyFromHeader, unsealApplicantFields } from '../middleware/unseal.js';

export const applicationsRouter: Router = Router();

const writeLimiter = rateLimit({
  windowMs: 60_000,
  limit: config.RATE_LIMIT_WRITE_PER_MINUTE,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please slow down and try again shortly.',
      retryable: true,
    },
  },
});

const readLimiter = rateLimit({
  windowMs: 60_000,
  limit: config.RATE_LIMIT_READ_PER_MINUTE,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

async function buildResponse(
  applicationId: string,
  sessionKey: CryptoKey | undefined,
): Promise<ApplicationResponse> {
  const application = await findApplicationById(applicationId);
  if (!application) throw new AppError('NOT_FOUND');

  const [car, leaseOption, verification, decision] = await Promise.all([
    findCarById(application.carId),
    findLeaseOption(application.leaseOptionId),
    findLatestVerification(applicationId),
    findDecisionByApplication(applicationId),
  ]);

  const summary: ApplicationSummary = {
    id: application.id,
    reference: application.reference,
    fullName: application.fullName,
    email: application.email,
    phone: application.phone,
    employmentStatus: application.employmentStatus,
    status: application.status,
    car,
    leaseOption,
    verification,
    decision,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
  };

  const facts = sensitiveFactsFrom(
    verification?.identity ?? null,
    verification?.credit ?? null,
    leaseOption,
  );

  const sensitive: SensitiveApplicationFields = {
    nationalIdLast4: application.nationalIdLast4,
    dateOfBirth: application.dateOfBirth,
    declaredMonthlyIncomeSar: application.declaredMonthlyIncomeSar,
    creditScore: facts.creditScore,
    verifiedMonthlyIncomeSar: facts.verifiedMonthlyIncomeSar,
    existingMonthlyObligationsSar: facts.existingMonthlyObligationsSar,
    debtToIncomeRatio: facts.debtToIncomeRatio,
  };

  return {
    application: summary,
    sealed: sessionKey ? await seal(sessionKey, currentKeyId(), sensitive) : null,
  };
}

applicationsRouter.post(
  '/applications',
  writeLimiter,
  unsealApplicantFields,
  async (req: Request, res: Response) => {
    const parsed = createApplicationSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError('VALIDATION_FAILED', {
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const sealedFields = req.sealedFields;
    const sessionKey = req.sessionKey;
    if (!sealedFields || !sessionKey) throw new AppError('SEALED_PAYLOAD_REQUIRED');

    const car = await findCarById(parsed.data.carId);
    if (!car) {
      throw new AppError('VALIDATION_FAILED', {
        details: [{ path: 'carId', message: 'Unknown car' }],
      });
    }

    const leaseOption = await findLeaseOption(parsed.data.leaseOptionId);
    if (!leaseOption || leaseOption.carId !== car.id) {
      throw new AppError('VALIDATION_FAILED', {
        details: [{ path: 'leaseOptionId', message: 'That lease option is not available for this car' }],
      });
    }

    const application = await createApplication({
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      nationalId: sealedFields.nationalId,
      dateOfBirth: sealedFields.dateOfBirth,
      employmentStatus: parsed.data.employmentStatus,
      declaredMonthlyIncomeSar: sealedFields.declaredMonthlyIncomeSar,
      carId: parsed.data.carId,
      leaseOptionId: parsed.data.leaseOptionId,
      consentVersion: parsed.data.consentVersion,
      consentGranted: parsed.data.consentGranted,
      ipAddress: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    });

    rememberSessionKey(application.id, sessionKey);

    res.status(201).json(await buildResponse(application.id, sessionKey));
  },
);

applicationsRouter.post(
  '/applications/:id/verify',
  writeLimiter,
  attachSessionKeyFromHeader,
  async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const result = await startVerification(id);

    if (req.sessionKey) rememberSessionKey(id, req.sessionKey);

    res.status(202).json({
      verificationId: result.verificationId,
      correlationId: result.correlationId,
      status: 'in_progress',
      pollUrl: `/api/applications/${id}`,
      suggestedPollIntervalMs: 700,
    });
  },
);

applicationsRouter.get(
  '/applications/:id',
  readLimiter,
  attachSessionKeyFromHeader,
  async (req: Request, res: Response) => {
    const response = await buildResponse(String(req.params.id), req.sessionKey);
    res.set('cache-control', 'no-store');
    res.json(response);
  },
);
