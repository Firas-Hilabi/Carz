# Applications

Create, verify, poll.

---

## `POST /api/applications`

Creates an application. Rate limited per IP (default 10/min,
`RATE_LIMIT_WRITE_PER_MINUTE`).

The application row and its consent record are written in one transaction.

```jsonc
{
  "fullName": "Test Applicant",
  "email": "test@example.com",
  "phone": "0512345678",              // 05XXXXXXXX, +9665… or 009665…
  "employmentStatus": "employed_private",
  "carId": "11111111-1111-4111-8111-111111111111",
  "leaseOptionId": "11111111-1111-4111-8111-1111111111a1",
  "consentGranted": true,             // must be true
  "consentVersion": "2026-08-v1",
  "sealed": {                         // required — see encryption.md
    "keyId": "VgtCSunlcxQpchth",
    "encryptedKey": "…",              // RSA-OAEP wrapped AES key
    "iv": "…",
    "ciphertext": "…"                 // { nationalId, dateOfBirth,
                                      //   declaredMonthlyIncomeSar,
                                      //   nonce, issuedAt }
  }
}
```

`nationalId`, `dateOfBirth` and `declaredMonthlyIncomeSar` must **not** appear as
plaintext properties. A request without a valid envelope is rejected with
`SEALED_PAYLOAD_REQUIRED`.

**`201`** returns the application plus a `sealed` block carrying the sensitive
figures. `reference` is human-quotable and excludes ambiguous characters; the
primary key is a UUID so it cannot be enumerated.

`carId` and `leaseOptionId` are checked to exist, and the lease option checked to
belong to that car, before the insert — so a bad id gives a clear 400 rather than
a foreign-key error as a 500.

The client IP is stored as a keyed HMAC on the consent record, never as an
address.

---

## `POST /api/applications/{id}/verify`

Returns **`202`**, not `200` — the work has been accepted, not finished. A
provider that hangs for fifteen seconds must not hold an HTTP connection, a
browser tab and the applicant's attention with it.

**Idempotent by construction.** At most one verification can be live per
application, enforced by a unique key rather than check-then-insert:

```sql
active_flag TINYINT GENERATED ALWAYS AS (IF(status = 'in_progress', 1, NULL)) STORED,
UNIQUE KEY uq_verification_active (application_id, active_flag)
```

MySQL has no partial indexes; `NULL`s do not collide in a unique index, so this
stands in for one. A second request gets `409 VERIFICATION_IN_PROGRESS` — which
is not an error condition, just "start polling".

Optional `X-Session-Key` header (the wrapped AES key) lets the server seal
polling responses after a restart.

```json
{
  "verificationId": "…",
  "correlationId": "…",
  "status": "in_progress",
  "pollUrl": "/api/applications/0f2c1a6e-…",
  "suggestedPollIntervalMs": 700
}
```

`correlationId` is sent to both providers as `X-Correlation-Id` and stored on
every attempt row.

---

## `GET /api/applications/{id}`

Poll until `application.decision` is non-null or `status` is `failed`.
`Cache-Control: no-store`.

Send `X-Session-Key` to receive the `sealed` block. Without it the response still
returns, but the sensitive figures are **omitted** — never downgraded to
plaintext.

```jsonc
{
  "application": {
    "status": "decided",
    "verification": {
      "status": "completed",
      "identity": { "outcome": "verified", "nameMatchScore": 0.98 },
      "credit":   { "outcome": "unavailable", "failureReason": "…HTTP 503." },
      "attempts": [
        { "provider": "identity", "attemptNumber": 1, "outcome": "success",
          "httpStatus": 200, "errorClass": null, "latencyMs": 284 },
        { "provider": "credit", "attemptNumber": 1, "outcome": "error",
          "httpStatus": 503, "errorClass": "http_5xx", "latencyMs": 191 }
      ]
    },
    "decision": {
      "outcome": "needs_review",
      "reasons": [{ "code": "CREDIT_UNAVAILABLE", "message": "…", "severity": "warning" }],
      "degradedSources": ["credit"],
      "policyVersion": "2026.08.1"
    }
  },
  "sealed": { }
}
```

`attempts` includes the calls that failed — that is the point. It is what answers
"why was this decided that way" six months later.

**Polling:** roughly 700ms. The server's upstream budget is 6 seconds total.
Tolerate a failed poll — verification runs server-side regardless, and showing an
error for one dropped request would mislead. The reference client requires four
consecutive failures before surfacing anything.
