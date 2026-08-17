# Carz Lease API

- **[`openapi.yaml`](./openapi.yaml)** — the contract, generated from the same
  zod schemas the server validates with. Browsable at **`/api/docs`**.
- The markdown files below cover what a spec cannot: why a route behaves as it
  does, and what a client should do about each error.

| Document | Contents |
|---|---|
| [`endpoints/applications.md`](./endpoints/applications.md) | Create, verify, poll |
| [`endpoints/catalogue.md`](./endpoints/catalogue.md) | Cars, health, public key |
| [`endpoints/mock-gov.md`](./endpoints/mock-gov.md) | The simulated providers |
| [`errors.md`](./errors.md) | Every error code and the correct response |
| [`encryption.md`](./encryption.md) | The envelope, and its threat model |
| [`mock-scenarios.md`](./mock-scenarios.md) | The National ID trigger table |
| [`decision-rules.md`](./decision-rules.md) | Eligibility policy |

## Conventions

Everything is served from one origin: the API under `/api`, the simulated
providers under `/mock-gov`, and the built frontend from `/`. Vite proxies both
prefixes in development, so client code uses relative URLs everywhere.

- **JSON** throughout; **UUIDv4** identifiers, so nothing is enumerable.
- **Errors** always take the shape in [`errors.md`](./errors.md). Branch on
  `error.code`, and respect `error.retryable`.
- **No personal data in URLs** — not in paths, not in query strings.
- **`Cache-Control: no-store`** on anything carrying personal data.
- **Rate limits** per IP, default 10/min writes and 120/min reads
  (`RATE_LIMIT_WRITE_PER_MINUTE`, `RATE_LIMIT_READ_PER_MINUTE`).

There is no version prefix. For a prototype, a `/v1` would promise a stability
nothing here can keep.

## Authentication

There is none, and it is a known gap: **anyone holding an application UUID can
read that application.** Production needs an authenticated applicant session and
an authorisation check on every read. Encryption protects the data in transit and
at rest; it says nothing about who may ask.

## The flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Carz API
    participant G as Identity register
    participant C as Credit bureau

    B->>A: GET /api/crypto/public-key
    A-->>B: keyId + RSA public JWK
    Note over B: Generate AES session key,<br/>wrap it, seal the sensitive fields

    B->>A: POST /api/applications { plaintext..., sealed }
    A-->>B: 201 { application, sealed }

    B->>A: POST /api/applications/{id}/verify
    A-->>B: 202 Accepted

    par Concurrently
        A->>G: POST /identity/verify (timeout, retry, breaker)
    and
        A->>C: POST /credit/check
    end

    A->>A: decide() — unavailability becomes needs_review
    A->>A: Persist decision + attempt trail

    loop Until decided
        B->>A: GET /api/applications/{id}
    end
```

**`verify` returns before the work is done.** It returns `202` and the client
polls. Holding the connection open would mean a provider that hangs for fifteen
seconds also holds a socket and a browser tab.

## Trying it

```bash
curl -s localhost:3000/api/health | jq
curl -s localhost:3000/api/cars | jq '.cars[0]'
curl -s localhost:3000/mock-gov/_control | jq '.scenarios'

# Take both providers down
curl -s -XPOST localhost:3000/mock-gov/_control \
  -H 'content-type: application/json' -d '{"forceOutage":true}'
```

Creating an application needs a sealed envelope.
[`examples/seal-request.mjs`](./examples/seal-request.mjs) does the whole flow in
plain Node with no dependencies.
