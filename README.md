# Carz — digital car lease application

A prototype lease application flow: enter your details, choose a car and lease
term, pass identity and affordability verification, and receive a decision —
**approved**, **rejected**, or **needs review**.

The verification providers are simulated and return the messy cases as well as
the happy path: verified, not verified, ambiguous, slow, malformed, transient
failure, and total silence.

```
├── shared/     API contract: types, zod schemas, envelope crypto
├── server/     Express API, decision engine, resilience layer, mock providers
│   └── docs/   API reference (Swagger UI at /api/docs)
└── web/        React application wizard
```

---

## Running it

```bash
docker compose up --build
```

Open **http://localhost:3000**. MySQL starts, the schema is created, the
catalogue is seeded, and one Node process serves both the React app and the API —
the same single-port shape used in production. MySQL is published on host port
**3307** so it will not collide with a local install.

Without Docker (Node 20+, MySQL 8):

```bash
npm install
cp .env.example .env    # set MYSQL_USER / MYSQL_PASSWORD
mysql -u root -p -e "CREATE DATABASE carz_lease CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
npm run dev             # API on :3000, web on :5173
```

| Command | Does |
|---|---|
| `docker compose up --build` | Whole stack on `:3000` |
| `npm run dev` | API on `:3000`, web on `:5173` |
| `npm test` | 106 unit tests, no database needed |
| `npm run build` / `npm start` | Production build, single port |
| `npm run keygen -w @carz/server` | Generates production keys |

**Start here:** the form has a **Simulation controls** panel. Each row fills in a
placeholder applicant and triggers one verification scenario in a single click.
To run all twelve from the terminal:

```bash
node server/docs/examples/seal-request.mjs --all
```

Deploying: [`DEPLOY.md`](./DEPLOY.md). API reference:
[`server/docs/`](./server/docs/).

---

## Key decisions

**The mock provider is a real HTTP service.** It runs in the same process but is
called over the network via `GOV_API_BASE_URL`, so the timeout, retry and
circuit-breaker code exercises real sockets, aborts and status codes. Going live
is a one-line env change.

**Verification is asynchronous.** `POST /applications/:id/verify` returns `202`
and the client polls. A provider that hangs for fifteen seconds must not hold an
HTTP connection open. Trade-off: the work runs as an unawaited promise, so a
restart mid-run orphans it — a reaper on boot marks stale runs failed. A job
queue is the real answer.

**The decision engine is a pure function.** No I/O, no database, no ambient
clock. That makes the truth table exhaustively testable and decisions
reproducible. Every decision stores the `policyVersion` that produced it.

**Idempotency is enforced by the database**, via a generated column and a unique
key rather than check-then-insert:

```sql
active_flag TINYINT GENERATED ALWAYS AS (IF(status='in_progress',1,NULL)) STORED,
UNIQUE KEY uq_verification_active (application_id, active_flag)
```

A double-click gets `409`, not two sets of billable provider calls.

**One contract.** `shared/` holds the types and zod schemas; client and server
both validate with them, and `openapi.yaml` is generated from them.

**Arabic and RTL** throughout, switchable from the header. Decision reasons are
translated client-side by their stable code, so the server never needs to know
the applicant's language.

**Deliberately out of scope:** authentication (anyone with an application UUID
can read it), versioned migrations, and money as decimal rather than float.

---

## Handling failure

**Absence of evidence is never rejection.** If a provider times out, goes down or
returns something unparseable, that says nothing about the applicant. Every one
of those paths ends in `needs_review`. It is enforced structurally:
`ProviderOutcome` has separate `unavailable` and `not_verified` values, and the
upstream client never throws — it returns a result carrying the reason.

| Failure | Handling |
|---|---|
| Slow | 2.5s per-attempt timeout under a 6s total deadline. A 15s hang resolves in ~6s |
| Down | Retry on timeout/5xx/network/429, never on 4xx. Exponential backoff with jitter |
| Sustained outage | Circuit breaker per provider, 5 failures → open 30s → single probe |
| Malformed 200 | Validated with zod, treated as ambiguous. Not retried |
| Partial evidence | Identity confirmed but bureau down is neither approve nor reject |
| Database down | Server starts anyway, `503 DB_UNAVAILABLE`, frontend shows a notice and keeps the form |

Every upstream call is recorded — provider, attempt, status, error class,
latency, correlation id — including the failures. Visible in the UI under
Technical detail.

---

## Security and sensitive data

**Encrypted in transit, twice.** On top of TLS, the National ID, date of birth
and income travel in a hybrid envelope: a per-session AES-256-GCM key wrapped
with the server's RSA-OAEP-256 key. This matters because nginx terminates TLS and
forwards plaintext HTTP to Node — without it the ID crosses that hop in the clear.
The envelope carries a nonce and timestamp; replays are refused. Plaintext PII is
rejected outright.

**Encrypted at rest.** The National ID is stored as AES-256-GCM ciphertext with a
keyed HMAC blind index for lookup and the last four digits for display. The index
is keyed rather than hashed — there are only ~10⁹ valid Saudi IDs.

**Never logged.** The logger redacts by field name on the write path, so
redaction is not something a caller can forget.

Also: strict CSP, parameterized queries, rate limiting, UUIDv4 ids, no PII in
URLs, `no-store` on personal data, consent stored with its wording version and
timestamp, client IP kept only as a keyed HMAC.

**What the applicant is told.** The engine's internal reasons describe how the
assessment works — name-match confidence, credit bands, debt-to-income limits.
The applicant sees a category instead; codes and figures sit behind the technical
panel.

**Limits.** This is not end-to-end encryption: the server holds the private key.
A compromised client sees everything. Keys live in env vars and belong in a KMS.
Losing `DATA_ENCRYPTION_KEY` makes stored IDs unrecoverable. Under PDPL, consent
and lawful basis are handled; retention and deletion are not.

---

## What I'd add next

1. Authentication and authorisation — the clearest gap.
2. A durable job queue for verification.
3. Retention and deletion; nothing currently expires.
4. Versioned migrations, and money as decimal end to end.
5. A reviewer queue — `needs_review` currently has nowhere to go.
6. KMS-managed keys with rotation.
7. Alerting on decision-mix drift; a rise in `needs_review` means a vendor is degrading.
8. Integration tests in CI.
9. Sanctions and PEP screening, and an affordability stress test.
10. Screen-reader audit, and an Arabic review by a native speaker.

---

## AI tools

I used Claude Code throughout — writing application code, generating the README
and the `server/docs/` reference from the code itself, and debugging.

**Where it fell short.** It was confident but wrong about runtime behaviour more
than once: a mock delay that silently collapsed to zero, a calendar that
double-mirrored its own arrows in RTL, and CSS overrides that lost to a library
stylesheet. None of it surfaced in tests — only in running the thing and reading
the output.

**How I verified it.** 106 unit tests weighted at the expensive parts: the
decision truth table with every boundary pinned, retry driven on fake timers, the
circuit breaker's half-open state, and envelope tamper and replay rejection. Then
all twelve scenarios end to end against the real API and database, checking the
timings matched the design. Security claims were checked rather than assumed —
plaintext PII refused, replayed envelopes refused, tampered ciphertext refused,
and the stored rows confirmed to be ciphertext by querying MySQL directly.

---

## Time spent

About four hours.
