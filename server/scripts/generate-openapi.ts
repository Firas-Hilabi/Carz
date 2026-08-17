import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';
import { z } from 'zod';
import {
  applicantContactSchema,
  createApplicationSchema,
  creditProviderRequestSchema,
  creditProviderResponseSchema,
  identityProviderRequestSchema,
  identityProviderResponseSchema,
  mockControlSchema,
  sealedApplicantFieldsSchema,
  sealedPayloadSchema,
} from '@carz/shared';
import { ERROR_CATALOGUE } from '../src/lib/errors.js';
import { POLICY, POLICY_VERSION } from '../src/services/decision.js';

const OUTPUT = fileURLToPath(new URL('../docs/openapi.yaml', import.meta.url));

function toSchema(schema: z.ZodType): Record<string, unknown> {
  return z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io: 'input',
    unrepresentable: 'any',
  }) as Record<string, unknown>;
}

const errorResponseSchema = {
  type: 'object',
  required: ['error'],
  properties: {
    error: {
      type: 'object',
      required: ['code', 'message', 'retryable'],
      properties: {
        code: {
          type: 'string',
          enum: Object.keys(ERROR_CATALOGUE),
          description: 'Stable machine-readable code. See docs/errors.md.',
        },
        message: { type: 'string', description: 'Safe to display to an end user.' },
        retryable: {
          type: 'boolean',
          description:
            'Whether repeating the identical request could plausibly succeed. Clients should ' +
            'never retry when this is false.',
        },
        details: { type: 'array', items: { type: 'object' }, nullable: true },
        correlationId: { type: 'string', description: 'Quote this to support.' },
      },
    },
  },
};

function errorResponse(description: string) {
  return {
    description,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
  };
}

const document = {
  openapi: '3.0.3',
  info: {
    title: 'Carz Lease API',
    version: '1.0.0',
    description: [
      'API for the Carz digital car-lease application prototype.',
      '',
      '## Reading this spec',
      '',
      'Request and response schemas here are generated from the same zod definitions the',
      'server validates with (`shared/src/schemas.ts`), so they cannot drift. Constraints',
      'that JSON Schema cannot express — the Saudi National ID checksum, the consent',
      'boolean that must be `true` — are still enforced and are described in prose.',
      '',
      '## Encryption',
      '',
      'Sensitive fields never travel in the clear, even over HTTPS. They are carried in a',
      '`sealed` envelope: a per-session AES-256-GCM key wrapped with the server RSA-OAEP',
      'public key from `GET /api/crypto/public-key`. See `docs/encryption.md` for a',
      'runnable walkthrough and the honest threat model.',
      '',
      '## Verification is asynchronous',
      '',
      '`POST /api/applications/{id}/verify` returns `202` immediately and the work',
      'continues server-side. Poll `GET /api/applications/{id}` until `decision` is',
      'non-null. A provider that hangs must not hold an HTTP connection open.',
    ].join('\n'),
    license: { name: 'Prototype — not licensed for production use' },
  },

  servers: [
    { url: 'http://localhost:3000', description: 'Local development' },
    { url: '/', description: 'Same origin as the served frontend' },
  ],

  tags: [
    { name: 'Catalogue', description: 'Cars and lease options. No personal data.' },
    { name: 'Applications', description: 'Creating, verifying and reading an application.' },
    { name: 'Cryptography', description: 'Key material for the transport envelope.' },
    { name: 'Operations', description: 'Health and readiness.' },
    {
      name: 'Mock government',
      description:
        'The simulated identity register and credit bureau. Present only because this is a ' +
        'prototype — a real deployment points GOV_API_BASE_URL elsewhere and does not mount ' +
        'these routes.',
    },
  ],

  paths: {
    '/api/health': {
      get: {
        tags: ['Operations'],
        summary: 'Service health',
        description:
          'Returns 503 when the database is unreachable, so a load balancer reaches the same ' +
          'conclusion a user would. A health check that reports "ok" during an outage is ' +
          'worse than none.',
        responses: {
          200: {
            description: 'Healthy, or degraded but serving',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Health' } } },
          },
          503: errorResponse('Database unreachable'),
        },
      },
    },

    '/api/cars': {
      get: {
        tags: ['Catalogue'],
        summary: 'List cars and their lease options',
        responses: {
          200: {
            description: 'The catalogue',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: { cars: { type: 'array', items: { type: 'object' } } },
                },
              },
            },
          },
          503: errorResponse('Database unreachable'),
        },
      },
    },

    '/api/crypto/public-key': {
      get: {
        tags: ['Cryptography'],
        summary: 'Fetch the server transport public key',
        description:
          'RSA-OAEP-256 public key as a JWK, with the `keyId` that must be echoed in every ' +
          'envelope. Cache for `maxAgeSeconds`. A restart with an ephemeral key changes the ' +
          '`keyId`; clients that present a stale one receive `SESSION_KEY_UNKNOWN` and should ' +
          're-fetch and retry once.',
        responses: {
          200: {
            description: 'Current public key',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PublicKey' } } },
          },
        },
      },
    },

    '/api/applications': {
      post: {
        tags: ['Applications'],
        summary: 'Create a lease application',
        description: [
          'Creates an application and records the applicant’s consent in the same transaction —',
          'an application we cannot prove consent for is not something we should be able to hold.',
          '',
          'The `sealed` envelope is mandatory. `nationalId`, `dateOfBirth` and',
          '`declaredMonthlyIncomeSar` are carried inside it and must not appear as plaintext',
          'properties; a request without a valid envelope is rejected with',
          '`SEALED_PAYLOAD_REQUIRED` rather than being quietly accepted.',
          '',
          'The envelope also carries a `nonce` and `issuedAt`. An envelope that has already been',
          'seen, or one older than two minutes, is refused with `SEALED_PAYLOAD_REPLAY`.',
          '',
          'Rate limited to 10 requests per minute: each one costs an RSA unwrap and, downstream,',
          'paid calls to two providers.',
        ].join('\n'),
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateApplication' },
            },
          },
        },
        responses: {
          201: {
            description: 'Created. `sealed` carries the sensitive figures.',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/ApplicationResponse' } },
            },
          },
          400: errorResponse('Validation failed, or the envelope was missing or unreadable'),
          409: errorResponse('The envelope was replayed'),
          429: errorResponse('Rate limited'),
          503: errorResponse('Database unreachable'),
        },
      },
    },

    '/api/applications/{id}': {
      get: {
        tags: ['Applications'],
        summary: 'Read an application',
        description: [
          'Poll this after starting verification until `application.decision` is non-null or',
          '`application.status` is `failed`.',
          '',
          'Send the wrapped session key in `X-Session-Key` to receive the `sealed` block. Without',
          'it the non-sensitive half of the response is still returned — sensitive figures are',
          'omitted rather than downgraded to plaintext.',
          '',
          'Responses are `Cache-Control: no-store`: personal data must not sit in a shared cache,',
          'or in the back-button cache of a device that has since changed hands.',
        ].join('\n'),
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
            description: 'Application id. A UUIDv4, so it cannot be enumerated.',
          },
          {
            name: 'X-Session-Key',
            in: 'header',
            required: false,
            schema: { type: 'string' },
            description: 'Base64url RSA-OAEP-wrapped AES session key.',
          },
        ],
        responses: {
          200: {
            description: 'The application',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/ApplicationResponse' } },
            },
          },
          404: errorResponse('No such application'),
          503: errorResponse('Database unreachable'),
        },
      },
    },

    '/api/applications/{id}/verify': {
      post: {
        tags: ['Applications'],
        summary: 'Start verification',
        description: [
          'Accepts the work and returns immediately. Verification runs server-side against both',
          'providers concurrently, then produces a decision.',
          '',
          '**Idempotent by construction.** At most one verification can be live per application,',
          'enforced by a unique key in the database rather than by a check-then-insert — a',
          'double-click gets `VERIFICATION_IN_PROGRESS`, not two sets of billable provider calls.',
        ].join('\n'),
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          {
            name: 'X-Session-Key',
            in: 'header',
            required: false,
            schema: { type: 'string' },
            description: 'Re-presents the session key so polling responses can be sealed.',
          },
        ],
        responses: {
          202: {
            description: 'Verification accepted and running',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    verificationId: { type: 'string', format: 'uuid' },
                    correlationId: { type: 'string', format: 'uuid' },
                    status: { type: 'string', enum: ['in_progress'] },
                    pollUrl: { type: 'string' },
                    suggestedPollIntervalMs: { type: 'integer' },
                  },
                },
              },
            },
          },
          404: errorResponse('No such application'),
          409: errorResponse('Already verifying, or already decided'),
          429: errorResponse('Rate limited'),
          503: errorResponse('Database unreachable'),
        },
      },
    },

    '/mock-gov/identity/verify': {
      post: {
        tags: ['Mock government'],
        summary: 'Simulated national identity register',
        description:
          'Behaviour is driven by digits 6–9 of the National ID — see docs/mock-scenarios.md. ' +
          'Returns 4xx for a malformed request, 5xx for a simulated outage, and in one scenario ' +
          'a well-formed HTTP 200 carrying a payload that violates this very contract.',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/IdentityRequest' } },
          },
        },
        responses: {
          200: {
            description: 'Register response',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/IdentityResponse' } },
            },
          },
          400: { description: 'Malformed request. Never retried by the client.' },
          503: { description: 'Simulated outage. Retried, then reported as unavailable.' },
        },
      },
    },

    '/mock-gov/credit/check': {
      post: {
        tags: ['Mock government'],
        summary: 'Simulated credit bureau',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreditRequest' } },
          },
        },
        responses: {
          200: {
            description: 'Bureau response',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/CreditResponse' } },
            },
          },
          400: { description: 'Malformed request' },
          503: { description: 'Simulated outage' },
        },
      },
    },

    '/mock-gov/_control': {
      get: {
        tags: ['Mock government'],
        summary: 'Read simulation state and the scenario catalogue',
        responses: { 200: { description: 'Current state plus every scenario with a sample ID' } },
      },
      post: {
        tags: ['Mock government'],
        summary: 'Change simulation behaviour',
        description:
          'Force a total outage, switch between deterministic and weighted-random modes, or add ' +
          'latency. Wired to the simulation panel in the UI so a reviewer can take the providers ' +
          'down mid-application.',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/MockControl' } },
          },
        },
        responses: { 200: { description: 'Updated state' } },
      },
    },
  },

  components: {
    schemas: {
      ApiError: errorResponseSchema,

      Health: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['ok', 'degraded'] },
          db: { type: 'string', enum: ['up', 'down'] },
          gov: {
            type: 'object',
            description: 'Circuit breaker state per provider.',
            properties: {
              identity: { type: 'string', enum: ['closed', 'open', 'half_open'] },
              credit: { type: 'string', enum: ['closed', 'open', 'half_open'] },
            },
          },
          uptimeSeconds: { type: 'integer' },
          version: { type: 'string' },
        },
      },

      PublicKey: {
        type: 'object',
        properties: {
          keyId: { type: 'string' },
          alg: { type: 'string', enum: ['RSA-OAEP-256'] },
          publicJwk: { type: 'object' },
          maxAgeSeconds: { type: 'integer' },
        },
      },

      SealedPayload: {
        ...toSchema(sealedPayloadSchema),
        description:
          'Hybrid encryption envelope. All fields are base64url. `encryptedKey` is the AES-256-GCM ' +
          'session key wrapped with the server RSA-OAEP public key, and is required on the first ' +
          'sealed request.',
      },

      SealedApplicantFields: {
        ...toSchema(sealedApplicantFieldsSchema),
        description:
          'The plaintext inside the envelope on POST /api/applications. `nationalId` must pass ' +
          'the Saudi checksum — a constraint JSON Schema cannot express, but which is enforced. ' +
          '`nonce` and `issuedAt` form the replay guard.',
      },

      ApplicantContact: toSchema(applicantContactSchema),

      CreateApplication: {
        ...toSchema(createApplicationSchema),
        description:
          'Note that `consentGranted` must be `true`: the schema type says boolean, the ' +
          'refinement says it must be accepted, and the request is rejected otherwise.',
      },

      ApplicationResponse: {
        type: 'object',
        properties: {
          application: {
            type: 'object',
            description:
              'Non-sensitive projection: status, chosen car and lease, verification summary ' +
              'including the per-attempt audit trail, and the decision once made.',
          },
          sealed: {
            allOf: [{ $ref: '#/components/schemas/SealedPayload' }],
            nullable: true,
            description:
              'Carries credit score, verified income, existing commitments and debt-to-income. ' +
              'Null when no live session key is available — never a plaintext fallback.',
          },
        },
      },

      IdentityRequest: toSchema(identityProviderRequestSchema),
      IdentityResponse: {
        ...toSchema(identityProviderResponseSchema),
        description:
          'A response failing this schema is treated as `ambiguous` and routed to human review. ' +
          'It is never treated as success: trusting a mangled HTTP 200 is how a lease gets ' +
          'approved on data nobody parsed.',
      },

      CreditRequest: toSchema(creditProviderRequestSchema),
      CreditResponse: {
        ...toSchema(creditProviderResponseSchema),
        description:
          '`no_record` is a definitive answer and maps to `not_verified`; `thin_file` maps to ' +
          '`ambiguous`. Neither is the same as the bureau being unreachable.',
      },

      MockControl: toSchema(mockControlSchema),
    },
  },

  'x-decision-policy': {
    version: POLICY_VERSION,
    description:
      'Thresholds used by the decision engine. Absence of evidence is never a rejection: any ' +
      'provider that fails to answer routes the application to needs_review, never to rejected.',
    thresholds: POLICY,
  },
};

const yaml = stringify(document, { lineWidth: 100 });

await writeFile(
  OUTPUT,
  `# GENERATED FILE — do not edit by hand.\n` +
    `# Regenerate with: npm run docs:openapi --workspace @carz/server\n` +
    `# Schemas come from shared/src/schemas.ts; paths and prose from scripts/generate-openapi.ts\n\n` +
    yaml,
  'utf8',
);

process.stdout.write(`Wrote ${OUTPUT}\n`);
