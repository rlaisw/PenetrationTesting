# Test Plan — Enable Cybermes and ARTEX Roles

Scope: enablement, role enforcement, verification/report rules, and error handling.
Layers follow the repo: Vitest unit, contract, integration, Playwright E2E. Every
case names the requirement(s) it proves. New tests reuse the existing fakes
(`FakeVerify`, `fake-artex.ts`, `fake-cybermes.mjs`, `fake-strix*.mjs`).

## 1. Unit (Vitest, `tests/unit/services/`, `tests/unit/install/`)

### Adapters and policy

| ID | Case | Setup | Expect | Reqs |
|---|---|---|---|---|
| U-01 | Cybermes exposes only allowlisted knowledge tools | fake MCP lists `search`, knowledge tools | adapter keeps knowledge tools, drops `exec`-style tools | FR-003 |
| U-02 | Cybermes returns a non-allowlisted tool | fake MCP returns forbidden tool | call refused, `tool_not_allowed` surfaced, no hints | FR-003 |
| U-03 | Cybermes binary missing | command points to `/nonexistent` | `Result` error, readiness `fail`, no throw | FR-002/FR-012 |
| U-04 | ARTEX login rejected | fake 401 on login | `auth_failed`, no verified write | FR-004/FR-010 |
| U-05 | ARTEX unreachable | fetch rejects/ECONNREFUSED | `transport_error` | FR-012 |
| U-06 | ARTEX malformed payload | 200 with wrong shape | `bad_response`, no write | FR-012 |
| U-07 | Verified finding mapping | ARTEX result with reproduction | `status: verified`; severity/CWE copied | FR-004/FR-013 |
| U-08 | Unreproduced finding | ARTEX `cannot_confirm` | persisted as cannot_confirm, never verified | FR-013 |
| U-09 | Duplicate hint verification | two results for same hint | one record per `origin_hint_id`, latest verified wins | Edge case |
| U-10 | Report filter | mixed verified/cannot_confirm | report lists verified only; `excluded_unverified` equals excluded count | FR-005 |
| U-11 | Report carries guidance flag | Cybermes skipped | `guidance.available=false` | FR-014/edge |
| U-12 | Readiness: ARTEX mandatory | readiness with artex `fail`, cybermes `fail` | verdict `blocked`; block live | FR-002 |
| U-13 | Readiness: Cybermes advisory only | artex pass, cybermes fail | still `ready` (Cybermes optional) | FR-002 |
| U-14 | Enablement parse | env with/without each command | roles enabled/disabled exactly per env | FR-001/FR-011 |
| U-15 | Out-of-scope verified target | ARTEX finding on non-scope IP | `invalid_output`, no save | FR-009 |
| U-16 | No secrets in results | adapter errors include token env | error message/detail has no token value | FR-010 |

### Guardrails/phases (regression, extend existing suites)

| ID | Case | Expect | Reqs |
|---|---|---|---|
| U-17 | verify before scan | `phase_order` denial, audited | FR-006 |
| U-18 | verify with mismatched scope hash | `scope_mismatch` 403, audited | FR-006 |
| U-19 | concurrent run per slug | second gets `phase_conflict` 409 | Edge |
| U-20 | rate limit exceeded | 429 with `rate_limited` reason | Edge |
| U-21 | audit write fails | action refused, error `audit_unavailable`, adapter not called | FR-008 |

## 2. Contract (Vitest, `tests/contract/install/`)

| ID | Case | Expect | Reqs |
|---|---|---|---|
| C-01 | Readiness schema accepts role checks | `component` enum covers cybermes/strix/artex/egress; `status` enum valid | FR-002 |
| C-02 | Verification response schema | `202` shape `{phase_run_id,status}`; report shape with `excluded_unverified` | FR-005 |
| C-03 | Error taxonomy stability | every code in the contract maps to a documented HTTP status and audit reason | FR-008/FR-012 |

## 3. Integration (Vitest, `tests/integration/packages/`)

Routes are exercised with supertest and fake adapters/fixtures; no network.

| ID | Scenario | Steps | Expect | Reqs |
|---|---|---|---|---|
| I-01 | Happy path | scope+approval → recon → scan → verify with fake ARTEX verifying all | 202 each; `verified/` populated; report built with all verified | US2/FR-004 |
| I-02 | Partial verification | fake ARTEX verifies 2 of 5 | report has 2 findings + `excluded_unverified: 3`; excluded titles absent | FR-005 |
| I-03 | ARTEX down before verify | verify adapter unavailable | 502 `assessment_failed`, run failed, no report | FR-012 |
| I-04 | ARTEX timeout | adapter sleeps past timeout | 504 `assessment_timeout`, no writes | FR-012 |
| I-05 | Cybermes down | SOP adapter unavailable | scan/verify still succeed; report notes guidance unavailable | FR-002/edge |
| I-06 | Cybermes non-allowlisted tool | fake MCP | degraded success, audit `tool_not_allowed` | FR-003 |
| I-07 | Verify without scan | call verify after recon only | 409 `phase_order`, audited denial | FR-006 |
| I-08 | Cross-user read | user B requests user A report/artifacts | 403/404, audited | FR-009 |
| I-09 | Audit-before-action | audit store stubbed to fail | adapter not invoked; 503 `audit_unavailable` | FR-008 |
| I-10 | Restart reproducibility | restart app with same env | adapters live, readiness consumed again, behavior unchanged | FR-011 |
| I-11 | Fake/live isolation | `FAKE_ADAPTERS=1` with live env set | fakes selected; no ARTEX/Cybermes calls | FR-001 |
| I-12 | Report immutability | rebuild after retest | original folder byte-identical; new folder for retest | US2/edge |

## 4. End-to-End (Playwright, `tests/e2e/install/`)

| ID | Journey | Steps | Expect | Reqs |
|---|---|---|---|---|
| E-01 | Stub mode login journey (existing) | login → chat | "Assistant is offline in stub mode."; no package calls | FR-014 |
| E-02 | Live-gated refusal | readiness degraded (`artex` fail) → start live | app refuses live mode; operator sees failure reason, no run possible | FR-002 |
| E-03 | Enabled roles visible | readiness ready → login → submit lab scope | scope accepted; recon/scan/verify progress state visible; report link appears only after verify | US2 |
| E-04 | Verified-only report | run E-03 to completion | report view lists only verified findings; excluded count shown; no unverified detail leaks | FR-005 |
| E-05 | Assistant cannot bypass gates | attempt scan via chat without approval/after scope change | request denied, audited; UI shows denial reason | FR-007 |
| E-06 | Cross-user isolation | Alice completes a run; Bob opens report URL | Bob gets 403/404; no cross-user data; audits present | FR-009 |
| E-07 | Restart reproducibility | restart stack, repeat E-03 with one target | same ready state and verified-only outcome | SC-007 |
| E-08 | Live acceptance (opt-in) | `LIVE_PACKAGES=1 scripts/install/acceptance.sh` on DVWA | report id printed; all confirmed findings have verification records | SC-002/SC-003 |

## 5. Negative/error matrix (traceability)

| Error code | Unit | Integration | E2E |
|---|---|---|---|
| `not_ready` | U-12, U-13 | I-10 | E-02 |
| `assessment_failed` | U-05, U-06 | I-03 | — |
| `assessment_timeout` | U-05 | I-04 | — |
| `auth_failed` | U-04 | I-03 | — |
| `transport_error` | U-05 | I-03 | — |
| `bad_response` | U-06 | I-03 | — |
| `tool_not_allowed` | U-02 | I-06 | — |
| `guidance_unavailable` | U-11 | I-05 | — |
| `phase_order` / `scope_mismatch` | U-17, U-18 | I-07 | E-05 |
| `rate_limited` / `phase_conflict` | U-19, U-20 | I-11 | — |
| `audit_unavailable` | U-21 | I-09 | — |

## 6. Exit criteria

- All new unit/contract/integration cases pass in `npm run test`.
- E-01…E-07 pass; E-08 is manual/opt-in and recorded with its report id.
- `npm run verify:audit` passes on the acceptance workspace.
- No regression in existing `tests/unit/services`, `tests/integration/packages`,
  `tests/e2e/install` suites.
