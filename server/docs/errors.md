# Error catalogue

Every error takes this shape:

```json
{
  "error": {
    "code": "SEALED_PAYLOAD_REPLAY",
    "message": "This request has already been submitted.",
    "retryable": false,
    "details": [{ "path": "nationalId", "message": "..." }],
    "correlationId": "0f2c1a6e-..."
  }
}
```

- **`code`** — stable and machine-readable. Branch on this, never on the status
  code alone; two different problems can share a 400.
- **`message`** — safe to show a user as-is.
- **`retryable`** — whether repeating the identical request could succeed.
- **`correlationId`** — joins what the user saw to what the server logged.

Source of truth: `server/src/lib/errors.ts`.

## Catalogue

| Code | Status | Retryable | Cause | What a client should do |
|---|---|---|---|---|
| `VALIDATION_FAILED` | 400 | no | A field failed validation; `details` carries `{path, message}` | Map onto the form. Do not resubmit unchanged |
| `SEALED_PAYLOAD_REQUIRED` | 400 | no | No valid `sealed` envelope | Client bug — sensitive fields must never be sent as plaintext |
| `SEALED_PAYLOAD_INVALID` | 400 | no | Envelope failed to unwrap, decrypt or validate | Re-negotiate a session key and retry once |
| `SESSION_KEY_UNKNOWN` | 400 | no | Sealed to a `keyId` the server no longer holds | Re-fetch the public key, re-wrap, retry **once** |
| `SEALED_PAYLOAD_REPLAY` | 409 | no | Nonce already used, or `issuedAt` outside the two-minute window | Build a fresh envelope. Usually a genuine double-submit |
| `NOT_FOUND` | 404 | no | No such application | Stop polling |
| `VERIFICATION_IN_PROGRESS` | 409 | yes | A run is already live | **Not an error.** Start polling — the run you wanted is happening |
| `VERIFICATION_ALREADY_DECIDED` | 409 | no | Already decided | Read the decision |
| `GOV_UNAVAILABLE` | 502 | yes | Upstream unreachable from a synchronous path | Rare; the async flow returns `needs_review` instead |
| `RATE_LIMITED` | 429 | yes | Per-IP limit exceeded | Back off. `RateLimit-Reset` says how long |
| `DB_UNAVAILABLE` | 503 | yes | MySQL unreachable | Show the service-down state. Retry with backoff; keep their form |
| `INTERNAL_ERROR` | 500 | yes | Unclassified | Show a generic failure, quote `correlationId` |

## Not errors

**A provider timing out returns `200`**, carrying a decision of `needs_review`
with the failing provider in `degradedSources`. The verification completed; what
it completed with was an absence of evidence.

**A rejected application is a `200`.** The request succeeded; the answer was no.

## Two distinctions

**`unavailable` vs `not_verified`** — the provider not answering is not the
provider saying no. Separate values in `ProviderOutcome`, so no `catch` block can
merge them.

**Connection failures vs query failures** — only connection-level MySQL errors
map to `DB_UNAVAILABLE`. A constraint violation is a bug and surfaces as
`INTERNAL_ERROR`; dressing it as "try again later" would hide it.

## Messages do not describe the system

`message` is deliberately vague about what broke — "we are temporarily unable to
process applications", not "we cannot reach our records system". A user-facing
string describing internal architecture is free reconnaissance and of no use to
the person reading it. `code` carries the precise meaning.

The exception is a provider that did not respond, which is stated plainly: that
is a fact about us, not the applicant.

## No personal data in errors

Not in `message`, `details` or `correlationId`. `details` reports the *path* of a
field that failed, never the value.
