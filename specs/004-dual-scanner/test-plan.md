# Test Plan — Dual Scanner (Strix and ARTEX)

Layers: Vitest unit, contract, integration (fake adapters, Supertest), Playwright E2E (gated on
`LIVE_PACKAGES=1`), plus a live acceptance extension. Every case cites the requirement it proves.

## 1. Unit (`tests/unit/services/`, `tests/unit/report/`)

| ID | Case | Expect | Reqs |
|---|---|---|---|
| U-01 | Merge identical candidates (same target/endpoint/CWE) | one candidate, both sources unioned | FR-004 |
| U-02 | Merge with CWE absent and normalized labels equal | merged | FR-004 |
| U-03 | Different weakness class on same endpoint | two candidates | FR-004 |
| U-04 | Titles differ but identity matches | merged (title is not identity) | FR-004, edge |
| U-05 | Merge keeps all sources and first body | `sources` union, body from first | FR-003/004 |
| U-06 | Merge ordering deterministic | artex-scan first, then strix by id | plan: merge |
| U-07 | Merge cap | overflow beyond cap counted, not silently dropped | FR-007 |
| U-08 | Verification mode labeling | ARTEX-only ⇒ `self-verified`; strix/both ⇒ `independent` | FR-006 |
| U-09 | ARTEX `scan()` maps findings to candidates | `source_package: artex-scan`, weakness class set | FR-003 |
| U-10 | ARTEX scan auth failure | `auth_failed`, no candidates | FR-008 |
| U-11 | ARTEX scan unreachable | `transport_error`, no candidates | FR-008 |
| U-12 | ARTEX scan malformed payload | `bad_response`, no candidates | FR-008 |
| U-13 | ARTEX scan timeout | `timeout`, treated as failed scanner | FR-008 |
| U-14 | Scan goal text is read-only | goal forbids exploit/state change | FR-009 |
| U-15 | Candidate target normalization | URL/host:port reduced to host | FR-003 |
| U-16 | Out-of-scope candidate | rejected before write | FR-003/009 |
| U-17 | Report coverage rendering | per-source status/counts rendered | FR-007 |
| U-18 | No secrets in scanner errors | token absent from messages | FR-012 |

## 2. Contract (`tests/contract/install/`)

| ID | Case | Expect | Reqs |
|---|---|---|---|
| C-01 | Hint additive fields | `weakness_class`, `sources` optional, valid | FR-003/004 |
| C-02 | Verified finding additive field | `verification_mode` enum valid, optional | FR-006 |
| C-03 | Manifest additive coverage | `scanners` object valid and optional; old manifests valid | FR-007 |

## 3. Integration (`tests/integration/packages/`)

| ID | Scenario | Expect | Reqs |
|---|---|---|---|
| I-01 | Both scanners succeed | both lanes populated; merge count; per-source `ran` | FR-001/002 |
| I-02 | Only ARTEX scan enabled | strix `disabled`, artex candidates verified | FR-001 |
| I-03 | ARTEX scan fails, Strix succeeds | run completes; report `artex: failed`; audit `scan_failed:artex` | FR-008 |
| I-04 | Strix fails, ARTEX scan succeeds | mirror of I-03 | FR-008 |
| I-05 | Both scanners fail | 502, phase failed, no verify/report | FR-008 |
| I-06 | Out-of-scope candidate | rejected + audited, run continues | FR-009 |
| I-07 | Merge cap smaller than candidate count | verification gets capped list; `excluded_unverified` counts all | FR-007 |
| I-08 | Verification unavailable after successful scans | fail closed, no `verified/`, no report | FR-008 |
| I-09 | Single scan approval covers both | both adapters invoked under one approval; per-scanner audits present | FR-001/010 |
| I-10 | Audit write fails before scan | adapters not called, 503 `audit_unavailable` | FR-010 |
| I-11 | Retest path uses dual scan and merge | retest hint lanes/merge behave like initial | FR-004 |
| I-12 | Cross-user isolation | user B cannot read A's candidates/coverage | FR-011 |

## 4. End-to-End (`tests/e2e/install/`)

| ID | Journey | Expect | Reqs |
|---|---|---|---|
| E-01 | Enable both scanners | readiness ready; run starts; both lanes visible | FR-001/002 |
| E-02 | Disabled ARTEX scan | report shows `artex: disabled`, verified-only outcome | FR-001/007 |
| E-03 | ARTEX scan failure | report shows `artex: failed`, Strix contribution verified | FR-008 |
| E-04 | Verification outage | no report is published; failure reason shown | FR-008 |
| E-05 | Report provenance | every finding shows independent/self-verified | FR-006 |
| E-06 | Live acceptance extension | `acceptance.sh` asserts `scanners`, `excluded_unverified`, verified-only | SC-002/003 |

## 5. Error matrix

| Condition | Unit | Integration | E2E |
|---|---|---|---|
| One scanner failed | U-10…U-13 | I-03, I-04 | E-03 |
| Both failed | — | I-05 | — |
| Out-of-scope candidate | U-16 | I-06 | — |
| Merge cap overflow | U-07 | I-07 | — |
| Verification unavailable | existing verify tests | I-08 | E-04 |
| Audit unavailable | existing audit tests | I-10 | — |
| Secrets in errors | U-18 | existing | — |

## 6. Exit criteria

- All unit/contract/integration cases pass in `npm run test`.
- E-01…E-06 pass with `LIVE_PACKAGES=1`; E-06 records report id in `docs/test-evidence.md`.
- `npm run verify:audit` passes on the acceptance workspace; lint/typecheck clean.
- No regression in existing 003 suites (verified-only reports, retest, readiness gate).
