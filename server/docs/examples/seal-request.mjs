#!/usr/bin/env node

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000';

const b64u = (bytes) =>
  Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const unb64u = (value) => new Uint8Array(Buffer.from(value, 'base64url'));

function withCheckDigit(firstNine) {
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const digit = Number(firstNine[i]);
    if (i % 2 === 0) {
      const doubled = digit * 2;
      sum += doubled > 9 ? doubled - 9 : doubled;
    } else {
      sum += digit;
    }
  }
  return firstNine + String((10 - (sum % 10)) % 10);
}

const sampleIdFor = (scenarioCode) => withCheckDigit(`10234${scenarioCode}`);

async function callApi(path, options = {}, { allowRetry = true } = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...options.headers,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;

  if (!response.ok) {
    if (response.status === 429 && allowRetry) {
      const resetSeconds = Number(response.headers.get('ratelimit-reset') ?? 60);
      const waitMs = (Number.isFinite(resetSeconds) ? resetSeconds : 60) * 1000 + 500;
      process.stdout.write(`[rate limited — waiting ${Math.ceil(waitMs / 1000)}s] `);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      return callApi(path, options, { allowRetry: false });
    }

    const error = new Error(payload?.error?.message ?? `HTTP ${response.status}`);
    error.code = payload?.error?.code;
    error.status = response.status;
    error.details = payload?.error?.details;
    throw error;
  }
  return payload;
}

async function fetchServerKey() {
  const body = await callApi('/api/crypto/public-key');
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    body.publicJwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt'],
  );
  return { keyId: body.keyId, publicKey };
}

async function createSession(serverKey) {
  const sessionKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const raw = await crypto.subtle.exportKey('raw', sessionKey);
  const wrapped = await crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    serverKey.publicKey,
    raw,
  );
  return { sessionKey, wrapped: b64u(new Uint8Array(wrapped)) };
}

async function seal(sessionKey, keyId, wrapped, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, sessionKey, plaintext);

  return {
    keyId,
    encryptedKey: wrapped,
    iv: b64u(iv),
    ciphertext: b64u(new Uint8Array(ciphertext)),
  };
}

async function open(sessionKey, sealed) {
  if (!sealed) return null;
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unb64u(sealed.iv) },
    sessionKey,
    unb64u(sealed.ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}

const DEFAULT_APPLICANT = {
  fullName: 'Test Applicant',
  email: 'test@example.com',
  phone: '0512345678',
  dateOfBirth: '1992-03-14',
  employmentStatus: 'employed_private',
  declaredMonthlyIncomeSar: 25000,
};

async function runApplication(nationalId, { quiet = false, applicant = DEFAULT_APPLICANT } = {}) {
  const log = quiet ? () => {} : (...args) => console.log(...args);

  const serverKey = await fetchServerKey();
  log(`  server key   : ${serverKey.keyId}`);

  const session = await createSession(serverKey);

  const { cars } = await callApi('/api/cars');
  const car = cars[0];
  const leaseOption = car.leaseOptions[0];
  log(`  car          : ${car.make} ${car.model} — ${leaseOption.termMonths} months`);
  log(`  applicant    : ${applicant.fullName}, ${applicant.declaredMonthlyIncomeSar} SAR/month`);

  const sealed = await seal(session.sessionKey, serverKey.keyId, session.wrapped, {
    nationalId,
    dateOfBirth: applicant.dateOfBirth,
    declaredMonthlyIncomeSar: applicant.declaredMonthlyIncomeSar,
    nonce: b64u(crypto.getRandomValues(new Uint8Array(16))),
    issuedAt: Date.now(),
  });

  const created = await callApi('/api/applications', {
    method: 'POST',
    body: {
      fullName: applicant.fullName,
      email: applicant.email,
      phone: applicant.phone,
      employmentStatus: applicant.employmentStatus,
      carId: car.id,
      leaseOptionId: leaseOption.id,
      consentGranted: true,
      consentVersion: '2026-08-v1',
      sealed,
    },
  });

  const applicationId = created.application.id;
  log(`  application  : ${created.application.reference} (${applicationId})`);

  const startedAt = Date.now();
  await callApi(`/api/applications/${applicationId}/verify`, {
    method: 'POST',
    headers: { 'x-session-key': session.wrapped },
  });

  let view = null;
  for (let attempt = 0; attempt < 90; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    view = await callApi(`/api/applications/${applicationId}`, {
      headers: { 'x-session-key': session.wrapped },
    });
    if (view.application.decision || view.application.status === 'failed') break;
  }

  const elapsedMs = Date.now() - startedAt;
  const decision = view?.application?.decision ?? null;
  const sensitive = await open(session.sessionKey, view?.sealed);
  const attempts = view?.application?.verification?.attempts ?? [];

  if (!quiet) {
    log(`  decision     : ${decision?.outcome ?? 'none'} in ${elapsedMs}ms`);
    for (const reason of decision?.reasons ?? []) log(`     - ${reason.code}: ${reason.message}`);
    if (decision?.degradedSources?.length) {
      log(`  degraded     : ${decision.degradedSources.join(', ')}`);
    }
    log(`  upstream     : ${attempts.length} call(s)`);
    for (const attempt of attempts) {
      log(
        `     - ${attempt.provider} #${attempt.attemptNumber} ` +
          `${attempt.errorClass ?? attempt.outcome} ` +
          `${attempt.httpStatus ?? '-'} ${attempt.latencyMs}ms`,
      );
    }
    log(`  sealed block : ${sensitive ? JSON.stringify(sensitive) : 'none'}`);
  }

  return { decision, elapsedMs, attempts, sensitive, applicationId, session };
}

const arg = process.argv[2];

const { scenarios } = await callApi('/mock-gov/_control');

if (arg === '--all') {
  let failures = 0;

  for (const scenario of scenarios) {
    process.stdout.write(`${scenario.code} ${scenario.title.padEnd(30)} `);

    try {
      await callApi('/mock-gov/_control', { method: 'POST', body: { forceOutage: false } });

      const { decision, elapsedMs, attempts } = await runApplication(scenario.sampleNationalId, {
        quiet: true,
        applicant: scenario.applicant,
      });
      const actual = decision?.outcome ?? 'none';
      const ok = actual === scenario.expected;
      if (!ok) failures++;

      console.log(
        `${ok ? 'PASS' : 'FAIL'}  ${actual.padEnd(13)} ` +
          `${String(elapsedMs).padStart(5)}ms  ${attempts.length} call(s)` +
          `${ok ? '' : `   expected ${scenario.expected}`}`,
      );
    } catch (error) {
      failures++;
      console.log(`ERROR ${error.code ?? ''} ${error.message}`);
    }
  }

  console.log(
    failures === 0
      ? '\nAll scenarios behaved as documented.'
      : `\n${failures} scenario(s) failed.`,
  );
  process.exit(failures === 0 ? 0 : 1);
} else {
  const nationalId = arg ?? sampleIdFor('0001');
  const scenario = scenarios.find((s) => s.sampleNationalId === nationalId);
  console.log(`Running application for National ID ${nationalId}`);
  await runApplication(nationalId, { applicant: scenario?.applicant ?? DEFAULT_APPLICANT });
}
