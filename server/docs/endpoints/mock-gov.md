# Mock government providers

The simulated identity register and credit bureau, mounted at `/mock-gov`.

**These exist only because this is a prototype.** A real deployment points
`GOV_API_BASE_URL` at the actual provider and does not mount them.

## Why it is a real HTTP service

It runs in the same process but is called **over the network**. That means the
timeout, retry and circuit-breaker code exercises real sockets, aborts, status
codes and JSON parsing — `AbortSignal` handling, telling a network failure from a
500, draining a body so the socket can be reused. None of that is exercised by
resolving a promise.

---

## `POST /mock-gov/identity/verify`

```jsonc
// request
{ "nationalId": "1023400011", "fullName": "Test Applicant", "dateOfBirth": "1990-04-12" }

// response
{
  "status": "verified",        // verified | not_verified | ambiguous
  "nameMatchScore": 0.98,
  "dobMatch": true,
  "idExpiryDate": "2031-08-16",
  "recordId": "REG-48213"
}
```

Behaviour is chosen by digits 6–9 of the National ID — see
[`../mock-scenarios.md`](../mock-scenarios.md). It returns `400` for malformed
input (never retried by the client), `503` for a simulated outage, `500` twice
then `200` for the retry-recovery case, a contract-violating `200` for the
malformed case, and no response at all for the hang.

## `POST /mock-gov/credit/check`

```jsonc
// request
{ "nationalId": "1023400011", "declaredMonthlyIncomeSar": 25000 }

// response
{
  "bureauStatus": "ok",        // ok | thin_file | no_record
  "creditScore": 720,
  "monthlyIncomeSar": 25000,
  "existingMonthlyObligationsSar": 1500,
  "reportId": "RPT-90112"
}
```

| Bureau says | Mapped to | Because |
|---|---|---|
| `ok` | `verified` | A complete answer |
| `thin_file` | `ambiguous` | Real data, not enough to score |
| `no_record` | `not_verified` | It looked and found nothing — a finding, not an outage |

That last row is the distinction the system rests on. `no_record` is information;
the bureau being unreachable is not.

## `GET` / `POST /mock-gov/_control`

`GET` returns the current state and the full scenario catalogue with a
checksum-valid sample ID for each. The UI panel reads this, so it cannot describe
behaviour the service does not have.

```jsonc
// POST
{
  "forceOutage": true,      // every provider 503s, whatever ID is used
  "mode": "random",         // weighted random instead of deterministic
  "extraLatencyMs": 3000
}
```

Any call clears the per-ID attempt counters, which makes the retry-recovery
scenario repeatable.

**No authentication on `_control`.** It is a development affordance. Behind an
operator credential and off by default if these ever shipped alongside real
routes.
