# Data Model — Dual Scanner (Strix and ARTEX)

Existing entities are extended additively; no migrations.

## Scanner (configuration)

| Field | Type | Rules |
|---|---|---|
| `name` | `strix \| artex` | one row per scan-capable package |
| `enabled` | boolean | Strix: command/url present; ARTEX: `ARTEX_SCAN_ENABLED=1` |
| `lane` | string | `hints/scan` (Strix), `hints/scan-artex` (ARTEX) |
| `candidate_cap` | integer | `STRIX_MAX_TURNS`-derived / `ARTEX_SCAN_MAX_HINTS` (default 12) |
| `status` | `ran \| failed \| disabled` | per run, surfaced in the report |

## Candidate (Hint, extended)

| Field | Type | Rules |
|---|---|---|
| `hint_id` | uuid | stable through merge |
| `phase` | `scan` | candidates only |
| `target` | string | normalized host, inside scope |
| `title`, `detail` | string | non-empty, size-limited, no secrets |
| `source_package` | `strix-scan \| artex-scan` | identifying scanner |
| `weakness_class` | string? | CWE id or normalized label (additive) |
| `sources` | string[]? | all scanners that produced the merged candidate (additive) |

## MergedCandidate

| Field | Type | Rules |
|---|---|---|
| `key` | string | `target\|endpoint\|weakness_class` (lowercased, normalized) |
| `candidate` | Candidate | first body kept; union of `sources` |
| `order` | integer | deterministic: scan-artex first, then strix by `hint_id` |

Merge invariants: no duplicate keys; every source retained; capped at `ARTEX_MAX_HINTS` with
overflow counted, never dropped silently.

## VerifiedFinding (extended)

| Field | Type | Rules |
|---|---|---|
| `retest_status` | `still-reproducible \| fixed \| cannot-confirm` | unchanged |
| `verification_mode` | `independent \| self-verified`? | additive; `self-verified` iff every source in `sources` (or `source_package`) is ARTEX |
| `origin_hint_id` mapping | via `hint_ids` | must belong to the merged set |

## SourceCoverage (report manifest, additive)

| Field | Type | Rules |
|---|---|---|
| `scanners[name].status` | `ran \| failed \| disabled` | required for each configured scanner |
| `scanners[name].candidates` | integer ≥ 0 | candidates contributed |
| `scanners[name].confirmed` | integer ≥ 0 | verified findings attributed to that source |
| `excluded_unverified` | integer ≥ 0 | unchanged meaning: merged candidates without a verified finding |
| `guidance.available` | boolean | unchanged |

## Report (unchanged rule)

Verified-only findings; excluded count; per-source coverage; immutable folder per publication.

## State transitions

Scan phase: `pending → running(strix ∥ artex) → settled(both|one) → merged`.
- both fail ⇒ phase `failed`, no verify/report.
- one fails ⇒ phase `completed`, report `scanners.<name>=failed`.
Verify: `pending → running → verified|cannot-confirm per candidate`; verification unavailable ⇒ run
`failed` and no report. Report: built once from verified findings and merged-set accounting.
