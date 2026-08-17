# Mock provider scenarios

The simulated register and bureau pick their behaviour from **digits 6–9 of the
National ID**, so every failure mode is reproducible on demand. Random failure
injection is right for soak testing and useless for a demo.

Digits 6–9 rather than the last four because the tenth digit is the checksum and
is not free to choose: an ID is `[5 free][4 scenario][check]`.

The catalogue lives in `shared/src/scenarios.ts` and is served from
`GET /mock-gov/_control`, so the simulator, this table and the UI panel cannot
disagree.

## The scenarios

| Code | Sample ID | Upstream behaviour | Expected |
|---|---|---|---|
| `0001` | `1023400011` | Verified, name match 0.98, score 720 | **approved** |
| `0002` | `1023400029` | `not_verified`; bureau returns `no_record` | **rejected** |
| `0003` | `1023400037` | Verified, name match only 0.71 | **needs_review** |
| `0004` | `1023400045` | HTTP 503 on every attempt | **needs_review** |
| `0005` | `1023400052` | Never responds (15s) | **needs_review** |
| `0006` | `1023400060` | Succeeds after ~2.0s | **approved** |
| `0007` | `1023400078` | HTTP 200 with an unrecognised status | **needs_review** |
| `0008` | `1023400086` | HTTP 500 twice, then 200 | **approved** |
| `0009` | `1023400094` | Identity succeeds; bureau 503 | **needs_review** |
| `0010` | `1023400102` | Verified, but the ID expired | **rejected** |
| `0011` | `1023400110` | Score 620 — grey band | **needs_review** |
| `0012` | `1023400128` | Score 700, but debt-to-income above 0.50 | **rejected** |

Any other checksum-valid ID gets the default: verified, score 720.

```bash
curl -s localhost:3000/mock-gov/_control | jq -r '.scenarios[] | "\(.code)  \(.sampleNationalId)  \(.expected)"'
```

## What each demonstrates

- **`0004`, `0005`** — outage and hang both end in `needs_review`, never
  `rejected`. `0005` also proves the deadline: it resolves in ~6s, not 15.
- **`0006`** — the counterweight. A 2-second response is healthy and must
  succeed, or a badly tuned timeout would look correct.
- **`0007`** — a syntactically fine 200 whose body violates the contract. Schema
  validation catches it.
- **`0008`** — proves retry *recovers* rather than failing more slowly. Note the
  retry budget is one attempt plus two retries, so the third call is the last
  available.
- **`0009`** — partial evidence: not enough to approve, nowhere near enough to
  reject.
- **`0002` vs `0004`** — the register saying *no* versus saying *nothing*.
- **`0011` vs `0012`** — declining for credit and declining for affordability,
  kept separate. `0012` has a good score and still fails.

Age and consent cases do not depend on the provider — enter a date of birth under
21 with any ID.

## Placeholder applicants

Each scenario also carries an `applicant` — name, contact details, date of birth,
employment and declared income. Clicking a row in the simulation panel fills the
form with it; `--all` uses the same fixtures.

This is not only convenience. **A scenario's expected outcome only holds for a
compatible applicant**: a date of birth under 21, a `student` employment status,
or a declared income more than 40% from the bureau's would each decide the case
independently. That is why `0011` declares 15,000 and `0012` declares 9,000 —
matching what the bureau reports for those IDs.

## Runtime controls

```bash
# Take both providers down, whatever ID is used
curl -XPOST localhost:3000/mock-gov/_control \
  -H 'content-type: application/json' -d '{"forceOutage":true}'

# Weighted random instead of deterministic
-d '{"mode":"random"}'

# Add latency to every response
-d '{"extraLatencyMs":3000}'
```

Any `_control` call clears the per-ID attempt counters, which is what makes
`0008` repeatable.

## Circuit breaker

Run `0004` five times and the identity breaker opens; further attempts fail
immediately without a network call.

```bash
curl -s localhost:3000/api/health | jq '.gov'
# { "identity": "open", "credit": "closed" }
```

It half-opens after 30 seconds and allows one probe. The two providers have
independent breakers — identity being down must not stop us asking the bureau.

## Running them all

```bash
node server/docs/examples/seal-request.mjs --all
```

Walks all twelve through the real encrypted API and asserts each outcome. Needs
the database. To exercise the providers alone, call them directly:

```bash
curl -s -XPOST localhost:3000/mock-gov/identity/verify \
  -H 'content-type: application/json' \
  -d '{"nationalId":"1023400045","fullName":"Test Applicant","dateOfBirth":"1990-04-12"}' -i
```
