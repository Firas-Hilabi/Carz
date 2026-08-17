import {
  exportSessionKey,
  generateNonce,
  generateSessionKey,
  importPublicKey,
  importSessionKey,
  open,
  seal,
  wrapSessionKey,
} from '@carz/shared';
import type {
  ApplicationResponse,
  ApplicationSummary,
  Car,
  HealthResponse,
  PublicKeyResponse,
  SealedPayload,
  SensitiveApplicationFields,
} from '@carz/shared';
import type { ScenarioSample } from '@carz/shared';

const SESSION_STORAGE_KEY = 'carz.session-key';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;
  readonly details?: unknown;
  readonly correlationId?: string;

  constructor(
    code: string,
    message: string,
    status: number,
    retryable: boolean,
    details?: unknown,
    correlationId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.details = details;
    this.correlationId = correlationId;
  }

  get isServiceDown(): boolean {
    return this.code === 'DB_UNAVAILABLE' || this.status === 503;
  }

  static networkFailure(): ApiError {
    return new ApiError(
      'NETWORK_UNAVAILABLE',
      'We could not reach Carz. Check your connection and try again.',
      0,
      true,
    );
  }
}

interface ServerKey {
  keyId: string;
  publicKey: CryptoKey;
  expiresAt: number;
}

let serverKey: ServerKey | null = null;
let sessionKey: CryptoKey | null = null;
let wrappedSessionKey: string | null = null;

async function fetchServerKey(force = false): Promise<ServerKey> {
  if (!force && serverKey && serverKey.expiresAt > Date.now()) return serverKey;

  const response = await request<PublicKeyResponse>('/api/crypto/public-key');
  serverKey = {
    keyId: response.keyId,
    publicKey: await importPublicKey(response.publicJwk),
    expiresAt: Date.now() + response.maxAgeSeconds * 1000,
  };

  wrappedSessionKey = null;
  return serverKey;
}

async function ensureSession(): Promise<{ key: CryptoKey; wrapped: string; keyId: string }> {
  const server = await fetchServerKey();

  if (!sessionKey) {
    const stored = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (stored) {
      try {
        sessionKey = await importSessionKey(stored);
      } catch {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }
    }
  }

  if (!sessionKey) {
    sessionKey = await generateSessionKey();
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, await exportSessionKey(sessionKey));
    } catch {
    }
  }

  if (!wrappedSessionKey) {
    wrappedSessionKey = await wrapSessionKey(server.publicKey, sessionKey);
  }

  return { key: sessionKey, wrapped: wrappedSessionKey, keyId: server.keyId };
}

function resetSession(): void {
  sessionKey = null;
  wrappedSessionKey = null;
  serverKey = null;
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...options.headers,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw ApiError.networkFailure();
  }

  if (response.status === 204) return undefined as T;

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const body = payload as {
      error?: {
        code?: string;
        message?: string;
        retryable?: boolean;
        details?: unknown;
        correlationId?: string;
      };
    } | null;

    throw new ApiError(
      body?.error?.code ?? 'INTERNAL_ERROR',
      body?.error?.message ?? 'Something went wrong. Please try again.',
      response.status,
      body?.error?.retryable ?? response.status >= 500,
      body?.error?.details,
      body?.error?.correlationId,
    );
  }

  return payload as T;
}

async function withSessionRecovery<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof ApiError && error.code === 'SESSION_KEY_UNKNOWN') {
      resetSession();
      await fetchServerKey(true);
      return call();
    }
    throw error;
  }
}

async function openSealed(sealed: SealedPayload | null): Promise<SensitiveApplicationFields | null> {
  if (!sealed || !sessionKey) return null;
  try {
    return await open<SensitiveApplicationFields>(sessionKey, sealed);
  } catch {
    return null;
  }
}

export interface ApplicationView {
  application: ApplicationSummary;
  sensitive: SensitiveApplicationFields | null;
}

export interface CreateApplicationValues {
  fullName: string;
  email: string;
  phone: string;
  employmentStatus: ApplicationSummary['employmentStatus'];
  nationalId: string;
  dateOfBirth: string;
  declaredMonthlyIncomeSar: number;
  carId: string;
  leaseOptionId: string;
  consentGranted: boolean;
}

export const CONSENT_VERSION = '2026-08-v1';

export const api = {
  async health(): Promise<HealthResponse> {
    return request<HealthResponse>('/api/health');
  },

  async listCars(): Promise<Car[]> {
    const { cars } = await request<{ cars: Car[] }>('/api/cars');
    return cars;
  },

  async createApplication(values: CreateApplicationValues): Promise<ApplicationView> {
    return withSessionRecovery(async () => {
      const session = await ensureSession();

      const sealed = await seal(
        session.key,
        session.keyId,
        {
          nationalId: values.nationalId,
          dateOfBirth: values.dateOfBirth,
          declaredMonthlyIncomeSar: values.declaredMonthlyIncomeSar,
          nonce: generateNonce(),
          issuedAt: Date.now(),
        },
        session.wrapped,
      );

      const response = await request<ApplicationResponse>('/api/applications', {
        method: 'POST',
        body: {
          fullName: values.fullName,
          email: values.email,
          phone: values.phone,
          employmentStatus: values.employmentStatus,
          carId: values.carId,
          leaseOptionId: values.leaseOptionId,
          consentGranted: values.consentGranted,
          consentVersion: CONSENT_VERSION,
          sealed,
        },
      });

      return {
        application: response.application,
        sensitive: await openSealed(response.sealed),
      };
    });
  },

  async startVerification(applicationId: string): Promise<void> {
    await withSessionRecovery(async () => {
      const session = await ensureSession();
      await request(`/api/applications/${applicationId}/verify`, {
        method: 'POST',
        headers: { 'x-session-key': session.wrapped },
      });
    });
  },

  async getApplication(applicationId: string, signal?: AbortSignal): Promise<ApplicationView> {
    const session = await ensureSession();
    const response = await request<ApplicationResponse>(`/api/applications/${applicationId}`, {
      headers: { 'x-session-key': session.wrapped },
      signal,
    });

    return {
      application: response.application,
      sensitive: await openSealed(response.sealed),
    };
  },

  async getSimulation(): Promise<{ state: SimulationState; scenarios: ScenarioSample[] }> {
    return request('/mock-gov/_control');
  },

  async setSimulation(patch: Partial<SimulationState>): Promise<{ state: SimulationState }> {
    return request('/mock-gov/_control', { method: 'POST', body: patch });
  },
};

export interface SimulationState {
  mode: 'scenario' | 'random';
  forceOutage: boolean;
  extraLatencyMs: number;
}
