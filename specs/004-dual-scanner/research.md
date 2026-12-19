# Phase 0 Research — Dual Scanner (Strix and ARTEX)

## 1. Execution model for two scanners

- **Decision**: run both enabled scanners concurrently inside the existing scan phase and merge
  only after both settle (or one fails).
- **Rationale**: matches the clarified spec; wall time tracks the slower scanner, and per-scanner
  caps keep the merged volume bounded. `Promise.allSettled` isolates failures.
- **Alternatives**: sequential Strix→ARTEX (deterministic but doubles scan time); separate phases
  (two approvals, more state).

## 2. Where ARTEX scan output lives

- **Decision**: a dedicated lane `hints/scan-artex/`, same hint schema, `source_package:
  "artex-scan"`.
- **Rationale**: preserves single-writer lanes and makes provenance visible without changing the
  Strix lane; verification still writes only `verified/`.
- **Alternatives**: reuse `hints/scan` (loses attribution); a new store repo (unnecessary).

## 3. Candidate identity for merge

- **Decision**: `target|endpoint|weakness class`, where weakness class is CWE when present and a
  normalized label otherwise; union all sources on collision.
- **Rationale**: the clarified spec; titles differ between scanners and are unreliable identity.
- **Alternatives**: titles (high false-split), target only (over-merge).

## 4. Verification independence labeling

- **Decision**: `verification_mode = self-verified` when all discovering sources are ARTEX,
  `independent` otherwise; stored on the verified finding, shown in reports.
- **Rationale**: documents the approved assumption without pretending to peer verification.
- **Alternatives**: require a peer verifier (out of scope, new architecture); omit the label
  (invisible bias).

## 5. Approval model

- **Decision**: one scan approval covers both scanners; audit `scan.start:<source>` per call.
- **Rationale**: clarified by the operator; keeps the UX single-step while retaining per-package
  audit traceability.
- **Alternatives**: separate approval (more friction, rejected); inherit verification approval
  (weakens consent).

## 6. Merge implementation location

- **Decision**: pure function in `packages/services/src/merge.ts`, orchestrated by
  `apps/orchestrator/src/phases/merge.ts`; unit-tested without Express.
- **Rationale**: dedupe is pure logic with high test value; keeping it out of routes avoids
  duplicating behavior in initial and retest paths.
- **Alternatives**: merge inside the route (harder to test); new package (unnecessary).

## 7. ARTEX scan API shape

- **Decision**: `ArtexClient.scan(ctx)` analogous to `verify(ctx)`: create a discovery task with an
  explicit read-only goal and target list, poll to terminal, export findings, map to hints.
- **Rationale**: reuses authentication, polling, error mapping and timeouts already hardened for
  verify; separate goal text keeps modes distinct.
- **Alternatives**: overload `verify` with a mode flag (confusing, shared parsing); ARTEX REST
  search endpoints (insufficient).

## 8. Bounded candidate volume

- **Decision**: cap per scanner at write time (`ARTEX_SCAN_MAX_HINTS`, Strix cap) and cap the
  merged list before verification (`ARTEX_MAX_HINTS`); overflow is counted as excluded.
- **Rationale**: the pilot already hit 60–90 minute verification stalls; caps are the proven
  control, and counting overflow keeps reports honest.
- **Alternatives**: uncapped (failed in practice); drop silently (breaks FR-007).

## 9. Degraded scanner behavior

- **Decision**: one failed scanner does not fail the phase as long as the other produced
  candidates; the report records `scanners.<name> = failed`. Both failing fails the phase.
  Verification unavailability still fails the whole run closed.
- **Rationale**: matches the spec edges; keeps coverage visible instead of binary.
- **Alternatives**: fail closed on any scanner error (loses useful coverage); silently continue
  (hides degradation).

## 10. Read-only enforcement

- **Decision**: encode read-only in the ARTEX scan task goal, keep scope/target gating and egress
  allowlist unchanged, and reject any candidate outside scope. No exploit tooling is granted for
  scan mode.
- **Rationale**: ARTEX is an exploitation framework; the product constraint must be explicit.
- **Alternatives**: rely on the agent's judgment (unacceptable); disable ARTEX scan features
  entirely (defeats the feature).

## 11. Contract changes

- **Decision**: additive optional fields only: `Hint.weakness_class`, `Hint.sources`,
  `VerifiedFinding.verification_mode`, `ReportManifest.scanners`. Regenerate types and mirror the
  schema copies so the freeze test keeps passing.
- **Rationale**: preserves existing workspaces, 001 manifests, and retest behavior.
- **Alternatives**: required fields (breaks old data); sidecar files (split truth).
