# Eligibility policy

The rules that turn two provider responses into **approved**, **rejected** or
**needs_review**. Implemented in `server/src/services/decision.ts` as a pure
function — `now` is a parameter, so the truth table is exhaustively testable and
decisions are reproducible. Every decision stores its `policyVersion`.

## The governing principle

> **Absence of evidence is never rejection.**

A provider that times out, goes down or returns something unparseable tells us
nothing about the applicant. Every such path ends in `needs_review`.

Auto-declining on our own outage would mean the decline rate silently tracks
vendor uptime, and the adverse-action notice states a reason that is not true.

Enforced structurally: `ProviderOutcome` has separate `unavailable` and
`not_verified` values, so no `catch` block can merge them.

## Thresholds

| Rule | Value |
|---|---|
| Minimum age | 21 |
| Maximum age at end of term | 70 |
| Credit — automatic decline below | 600 |
| Credit — automatic approval at or above | 650 |
| Name match — automatic approval at or above | 0.90 |
| Name match — treated as a different person below | 0.70 |
| Debt-to-income — automatic approval at or below | 0.40 |
| Debt-to-income — automatic decline above | 0.50 |
| Declared vs verified income — review beyond | ±40% |

Debt-to-income is `(existing obligations + this lease payment) / verified income`.
The new payment is included: the question is whether they can afford the lease
they are applying for.

## Order

Availability first (recorded in `degradedSources`, never blocking), then blocking
reasons, then review reasons. Any blocking reason → `rejected`; otherwise any
review reason → `needs_review`; otherwise `approved`. Reasons return
blocking-first.

## Blocking — reject

| Code | Condition |
|---|---|
| `IDENTITY_NOT_VERIFIED` | Definitive `not_verified` from the register |
| `IDENTITY_NAME_MISMATCH` | Name match below 0.70 |
| `ID_EXPIRED` | National ID already expired |
| `ID_EXPIRES_BEFORE_LEASE_END` | ID lapses before the term ends |
| `APPLICANT_UNDER_MIN_AGE` | Under 21 today |
| `APPLICANT_OVER_MAX_AGE_AT_TERM` | Over 70 at end of term |
| `CREDIT_BELOW_THRESHOLD` | Score below 600 |
| `AFFORDABILITY_DTI_TOO_HIGH` | Debt-to-income above 0.50 |

## Review — needs a person

| Code | Condition |
|---|---|
| `IDENTITY_UNAVAILABLE` / `CREDIT_UNAVAILABLE` | Provider did not answer |
| `IDENTITY_AMBIGUOUS` | Register returned `ambiguous` |
| `IDENTITY_NAME_PARTIAL_MATCH` | Name match 0.70–0.90 |
| `IDENTITY_DOB_MISMATCH` | Date of birth does not match |
| `CREDIT_NO_RECORD` | No credit file at all |
| `CREDIT_THIN_FILE` | Too little history to score |
| `CREDIT_BORDERLINE` | Score 600–649 |
| `AFFORDABILITY_BORDERLINE` | Debt-to-income 0.40–0.50 |
| `INCOME_UNVERIFIED` | Bureau answered but reported no income |
| `INCOME_DECLARATION_MISMATCH` | Declared income more than 40% off |
| `EMPLOYMENT_NEEDS_REVIEW` | Student or not currently employed |

`CREDIT_NO_RECORD` is review, not rejection — a first-time borrower is
indistinguishable from it. `INCOME_DECLARATION_MISMATCH` is usually innocent: a
bonus, a second job, or net reported instead of gross.

## Boundaries

Pinned in tests, because off-by-one errors in lending rules are the expensive
kind:

| Input | Result |
|---|---|
| Score 599 / 600 / 649 / 650 | rejected / review / review / approved |
| DTI 0.40 / 0.41 / 0.50 / 0.51 | approved / review / review / rejected |
| Name match 0.69 / 0.70 / 0.89 / 0.90 | rejected / review / review / approved |
| Age 20 / 21 | rejected / approved |

Age counts birthdays rather than dividing days by 365.25.

## What the applicant sees

Not this table. These codes describe how the assessment works — collectively a
specification of the decision engine. The client collapses them into categories
(identity / document / eligibility / lending criteria) and puts the codes behind
a technical panel. The API still returns everything; support and the audit trail
need it. Mapping: `web/src/lib/publicReasons.ts`.

Two exceptions: provider unavailability is stated plainly, and rejections keep a
distinguishable category — an adverse automated decision has to carry a
meaningful reason.

## What this is not

These thresholds are invented for a prototype. Real underwriting involves
regulatory minimums, risk appetite, residual tables and model validation. Nothing
here screens for sanctions or PEP status, and there is no affordability stress
test — both mandatory in production.
