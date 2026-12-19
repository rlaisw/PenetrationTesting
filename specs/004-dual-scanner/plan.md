# Implementation Plan: Dual Scanner (Strix and ARTEX)

**Branch**: `004-dual-scanner` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-dual-scanner/spec.md`

## Summary

Give ARTEX a second, independent scan role beside Strix. A scan phase runs recon once, then both
enabled scanners concurrently against the recon manifest, each writing candidates to its own lane
with source attribution. Candidates merge by target + endpoint + weakness class (CWE when present,
normalized label otherwise) while keeping all discovering sources. ARTEX verifies the merged set,
remains the only writer of verified findings, and every published finding states independent vs
self-verified verification. Reports stay verified-only and add per-source coverage and excluded
counts. One scan approval covers all enabled scanners; each scanner invocation is audited separately.

## Technical Context

**Language/Version**: TypeScript 5.7 / Node 22 (existing monorepo)

**Primary Dependencies**: Express 4 routes, AJV contracts, pino, Vitest/Supertest/Playwright; external
Strix CLI, ARTEX REST API (new `ArtexClient.scan`), Cybermes MCP (unchanged, advisory)

**Storage**: file-based per-workspace JSON under `DATA_ROOT` (hints/verified/reports repos,
hash-chained audit); ARTEX keeps its PostgreSQL

**Testing**: Vitest unit/contract/integration + Playwright E2E; fake artifact/HTTP adapters reused

**Target Platform**: Linux single pilot host; Docker for scanners and lab targets

**Project Type**: web service + UI monorepo (`apps/*`, `packages/*`)

**Performance Goals**: concurrent scans (wall time ≈ slowest scanner, not the sum); per-scanner
candidate caps bound verification input; readiness under 5 minutes

**Constraints**: read-only scanning; egress-limited to approved IP/CIDR; one run per slug;
verification mandatory; ARTEX loopback-only; no auto-exploit

**Scale/Scope**: 2-user pilot; two scanners; one merged candidate list per run; 4 phases

## Constitution Check

`.specify/memory/constitution.md` is the unfilled template, so the effective gates are
`AGENTS.md` plus the governance design.

| Gate | Status | Notes |
|---|---|---|
| Guardrails on every route, no bypass | PASS | Dual scan reuses the scan approval and `gates()`; new ARTEX scan call is inside the existing route |
| Audit before action; audit failure ⇒ no run | PASS | Per-scanner `scan.start:<source>` and `merge` entries via `auditOrFail` |
| Denials audited, stable reasons, no leaks | PASS | Scanner failure/out-of-scope reasons from the existing taxonomy |
| Scope/approval bound to scope hash | PASS | Single scan approval; ARTEX scan gets the same scope hash and manifest |
| Specs before code | PASS | This plan follows the spec |
| No secrets committed | PASS | Tokens stay in env |

No violations; Complexity Tracking not needed.

## Project Structure

```text
specs/004-dual-scanner/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── test-plan.md
├── contracts/dual-scan.md
└── tasks.md            # /speckit.tasks, later

apps/orchestrator/src/
├── config.ts                     # ARTEX_SCAN_ENABLED, ARTEX_SCAN_MAX_HINTS
├── routes/strix.ts               # scan phase becomes dual scan (Promise.allSettled)
├── phases/merge.ts               # new: dedupe + provenance merge
├── phases/report-view.ts         # verification_mode, per-source coverage
└── routes/{verify,reports,retest}.ts  # merged candidates, source coverage

packages/services/src/
├── artes-client.ts               # new scan(ctx) method + scan error mapping
└── merge.ts                      # new: candidate key + merge (unit-tested)

packages/contracts/schemas/
├── hint.schema.json              # additive: weakness_class?, sources?
├── verified-finding.schema.json  # additive: verification_mode?
└── report-manifest.schema.json   # additive: scanners? coverage object

packages/store/src/               # hints lanes (scan, scan-artex), report rendering
```

**Structure Decision**: extend in place. ARTEX scanning is a new adapter method plus a merge step
and additive contract fields; no new service or package.

## Dual Scan Design

1. **Config**: `ARTEX_SCAN_ENABLED` (default off), `ARTEX_SCAN_MAX_HINTS` (default 12), existing
   `ARTEX_MAX_HINTS` caps verification input. Strix keeps `STRIX_MAX_TURNS`.
2. **Scan phase** (`/strix/scan`): after recon, build the scan context once; run enabled scanners
   with `Promise.allSettled` so one failure cannot cancel the other. Each result is scope-checked
   and normalized (`hintHost`) before writing: Strix → `hints/scan/`, ARTEX → `hints/scan-artex/`.
   Audit `scan.start:strix` / `scan.start:artex` before each call (single approval covers both).
3. **ARTEX scan** (`ArtexClient.scan`): task goal is discovery-only, explicitly read-only (no
   exploit/state change), bounded to the manifest targets; maps ARTEX findings to candidates with
   `source_package: "artex-scan"` and a weakness class.
4. **Merge** (`phases/merge.ts`, pure function for unit tests): key = `target|endpoint|weakness
   class`; keeps first candidate body, unions `sources`, caps at the configured limit with a
   deterministic order (scan-artex then strix by stable id).
5. **Verify**: the verify route consumes the merged list (not raw lanes), and `reportView` counts
   excluded candidates from the merged set. `verification_mode` is `self-verified` when every
   source is ARTEX and `independent` otherwise.
6. **Report**: verified-only, `excluded_unverified`, `guidance`, plus per-source coverage
   (`ran | failed | disabled`, candidate count, confirmed count).

## Error Handling

| Failure | Detection | Behavior | Audited reason |
|---|---|---|---|
| ARTEX scan unavailable/failed | `scan()` `Result` error | Strix scan result still used; merge proceeds; report `scanners.artex = failed` | `scan_failed:artex` |
| Strix scan failed | same | ARTEX candidates used; `scanners.strix = failed` | `scan_failed:strix` |
| Both scanners failed | both errors | scan phase fails closed; no verify/report | `assessment_failed` |
| ARTEX scan timeout | adapter timeout | treated as failed scanner (degraded), not run failure | `timeout` |
| Out-of-scope candidate | `hintHost` + `targetAllowed` | candidate rejected, audited, run continues | `out_of_scope` |
| Malformed candidate payload | adapter validation | scanner marked failed; other result used | `bad_response` |
| Merge limit exceeded | cap after merge | overflow excluded and counted, never silently dropped | `merge_capped` |
| ARTEX verification error | existing verify mapping | fail closed, no `verified/`, no report | `auth_failed`/`transport_error`/`bad_response` |
| Audit write fails | `auditOrFail` | scan/merge refused before adapter call | `audit_unavailable` |
| ARTEX scan violates read-only | scope/egress guard + task prompt | action refused/blocked; audited | `policy_denied` |

Contract additions stay additive/optional so existing workspaces and 001 manifests remain valid.

## Test Strategy

Full case list in [test-plan.md](./test-plan.md): unit (merge key/provenance/caps, scan adapter
errors, report labeling), contract (schema compatibility), integration (dual scan, one/both
scanner down, out-of-scope, merge cap, per-source coverage), E2E (enable/disable, degraded
coverage, report labeling), plus live acceptance extension.
