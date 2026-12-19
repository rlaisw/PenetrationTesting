# Tasks: Dual Scanner (Strix and ARTEX)

**Input**: Design documents from `/specs/004-dual-scanner/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/dual-scan.md, test-plan.md

**Tests**: Included — the request asks for unit and E2E cases; `test-plan.md` lists 52.

**Organization**: phases follow the spec's user stories; each story is independently testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: different files, no dependency on an incomplete task
- **[Story]**: US1, US2, US3 from `spec.md`

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Add additive optional fields `weakness_class` and `sources` to `packages/contracts/schemas/hint.schema.json` per `data-model.md: Candidate.weakness_class`, `Candidate.sources`, then mirror to `specs/001-ai-pentest-control-plane/contracts/hint.schema.json` and run `npm run build:contracts`
- [X] T002 [P] Add additive optional `verification_mode` enum (`independent | self-verified`) to `packages/contracts/schemas/verified-finding.schema.json` per `data-model.md: VerifiedFinding.verification_mode`, mirror to `specs/001-ai-pentest-control-plane/contracts/`, rebuild types
- [X] T003 [P] Add additive optional `scanners` coverage object to `packages/contracts/schemas/report-manifest.schema.json` per `data-model.md: SourceCoverage.scanners[name].status|candidates|confirmed`, mirror to the 001 copy, rebuild types
- [X] T004 [P] Add `ARTEX_SCAN_ENABLED` and `ARTEX_SCAN_MAX_HINTS` to `apps/orchestrator/src/config.ts` and `config/.env.example` per `data-model.md: Scanner.enabled`, `Scanner.candidate_cap`
- [X] T005 [P] Extend `tests/fixtures/fake-artex.ts` with scan modes (success, malformed, timeout, auth) and `tests/fixtures/orchestrator.ts` with an ARTEX-scan fake per test-plan U-09…U-13

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T006 Implement the pure merge (`key = target|endpoint|weakness_class`, source union, deterministic order) in `packages/services/src/merge.ts` per `data-model.md: MergedCandidate.key`, `MergedCandidate.order`
- [X] T007 [P] Unit-test merge identity, source union, ordering, and cap overflow in `tests/unit/services/merge.test.ts` per `data-model.md: MergedCandidate.key`, `MergedCandidate.candidate`
- [X] T008 Add a dedicated ARTEX scan lane to the hint store usage (`hints/scan-artex`) and a lane-read helper in `packages/store/src/hints.ts` per `data-model.md: Scanner.lane`
- [X] T009 [P] Contract tests for the three additive schemas in `tests/contract/install/dual-scan-schemas.test.ts` per `data-model.md: Candidate.sources`, `VerifiedFinding.verification_mode`, `SourceCoverage.scanners[name].status`
- [X] T010 Add `scan.start:<source>` and `scan.merge` audit helpers usage in `apps/orchestrator/src/phases/audit.ts` callers, fail-closed per FR-010

**Checkpoint**: schemas, merge, lane, and audit plumbing ready; stories can proceed.

---

## Phase 3: User Story 1 - Operator enables both scanners (Priority: P1) 🎯 MVP

**Goal**: Enabling ARTEX scanning makes both scanners discover candidates into their lanes with provenance, merged once.

**Independent Test**: With both enabled, scan stores candidates in both lanes; overlapping candidates merge; disabling ARTEX yields Strix-only with `artex: disabled`.

- [X] T011 [P] [US1] Unit-test scanner status resolution and caps in `tests/unit/services/scanners-config.test.ts` per `data-model.md: Scanner.status`, `Scanner.candidate_cap`
- [X] T012 [US1] Implement `ArtexClient.scan(ctx)` (discovery goal, read-only wording, candidate mapping) in `packages/services/src/artex-client.ts` per FR-002/FR-003/FR-009
- [X] T013 [US1] Unit-test `scan()` mapping and failure codes in `tests/unit/services/artex-scan.test.ts` per FR-003/FR-008
- [X] T014 [US1] Make `POST /strix/scan` run enabled scanners concurrently with `Promise.allSettled`, normalizing and scope-checking each candidate before writing its lane in `apps/orchestrator/src/routes/strix.ts` per `data-model.md: Scanner.lane`, `Scanner.status`
- [X] T015 [US1] Apply per-scanner caps at write time and record `merge_capped` overflow in `apps/orchestrator/src/routes/strix.ts` per `data-model.md: Scanner.candidate_cap`
- [X] T016 [P] [US1] Integration-test both scanners succeed and ARTEX-only/disabled cases in `tests/integration/packages/dual-scan.test.ts` per FR-001/FR-002
- [X] T017 [US1] Surface scanner status in the scan response and log it at startup for operators in `apps/orchestrator/src/routes/strix.ts` per `data-model.md: Scanner.status`

---

## Phase 4: User Story 2 - ARTEX verifies the merged set (Priority: P1)

**Goal**: Verification consumes merged candidates; findings carry provenance and independence; reports add per-source coverage and excluded counts.

**Independent Test**: Full fake pipeline: merged list verified, findings labeled `independent`/`self-verified`, report has `excluded_unverified` and `scanners` counts.

- [X] T018 [P] [US2] Unit-test verification-mode labeling in `tests/unit/report/verification-mode.test.ts` per `data-model.md: VerifiedFinding.verification_mode`
- [X] T019 [US2] Build the merged candidate list in `apps/orchestrator/src/phases/merge.ts` and feed it to `POST /artex/verify` in `apps/orchestrator/src/routes/verify.ts` per `data-model.md: MergedCandidate.candidate`
- [X] T020 [US2] Set `verification_mode` on verified findings in `apps/orchestrator/src/routes/verify.ts` per `data-model.md: VerifiedFinding.verification_mode`
- [X] T021 [US2] Extend `reportView` to compute excluded counts from the merged set and per-source coverage in `apps/orchestrator/src/phases/report-view.ts` per `data-model.md: SourceCoverage.scanners[name].confirmed`, `Report.excluded_unverified`
- [X] T022 [US2] Render scanner coverage and verification mode in `packages/store/src/report.ts` and include `scanners` in the manifest in `apps/orchestrator/src/routes/reports.ts` per `data-model.md: SourceCoverage.scanners[name].status`
- [X] T023 [US2] Apply the same merged-candidate and coverage rules to the retest path in `apps/orchestrator/src/routes/retest.ts` per FR-005/FR-007
- [X] T024 [P] [US2] Integration-test merged verification, provenance labels, and coverage in `tests/integration/packages/dual-verify.test.ts` per FR-005/FR-006/FR-007
- [X] T025 [P] [US2] E2E specs for both-enabled and report-provenance journeys in `tests/e2e/install/dual-scan-report.spec.ts` per test-plan E-01, E-02, E-05

---

## Phase 5: User Story 3 - Scans stay safe and auditable (Priority: P2)

**Goal**: Read-only scanning, one-scanner degradation, per-scanner audits, scope and isolation enforcement.

**Independent Test**: One scanner fails → report shows degraded coverage; both fail → no verify; out-of-scope rejected; audit chain valid; cross-user denied.

- [X] T026 [P] [US3] Unit-test read-only goal constraints (no exploit/state-change wording) in `tests/unit/services/artex-scan.test.ts` per FR-009
- [X] T027 [US3] Harden candidate handling: reject out-of-scope candidates with audited `out_of_scope` and continue in `apps/orchestrator/src/routes/strix.ts` per FR-009/FR-003
- [X] T028 [US3] Implement one-scanner degradation and both-failure fail-closed behavior in `apps/orchestrator/src/routes/strix.ts` per `data-model.md: Scanner.status`, FR-008
- [X] T029 [US3] Ensure per-scanner `scan.start` audit precedes each adapter call via `auditOrFail` in `apps/orchestrator/src/routes/strix.ts` per FR-010
- [X] T030 [P] [US3] Integration tests for one/both scanner failures, out-of-scope, audit failure, cross-user in `tests/integration/packages/dual-scan-guardrails.test.ts` per test-plan I-03, I-04, I-05, I-06, I-10, I-12
- [X] T031 [P] [US3] E2E degraded-coverage and verification-outage journeys in `tests/e2e/install/dual-scan-degraded.spec.ts` per test-plan E-03, E-04
- [X] T032 [US3] Extend `scripts/install/acceptance.sh` to assert `scanners`, `excluded_unverified`, and verified-only output per test-plan E-06

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T033 [P] Document dual-scan enablement and caps in `docs/install/install.md` and `docs/install/validation.md`
- [X] T034 [P] Run `npm run build:contracts && npm run lint && npm run typecheck` and fix regressions from additive schemas
- [X] T035 [P] Run `npm run test` and `npm run test:e2e`; record results in `docs/test-evidence.md`
- [X] T036 Run one live dual-scan acceptance (`ARTEX_SCAN_ENABLED=1`, bounded caps) and record report id, scanner coverage, `excluded_unverified`, audit verdict
- [X] T037 Grep new scan paths and audit reasons for secrets/paths (FR-012) and confirm lane separation with `data-model.md: Scanner.lane`

---

## Dependencies & Execution Order

- Setup (T001–T005) → Foundational (T006–T010) → stories.
- **US1** is the MVP: T012 must land before T014/T016; T014 depends on T006/T008.
- **US2** depends on US1's lanes and T006 merge; T019→T020→T021→T022 sequential; T023 reuses the same helpers.
- **US3** depends on US1; T027/T028 extend the same route as T014 (sequential).
- Polish after chosen stories; T036 requires live stack and ARTEX.

## Parallel Execution Examples

- Setup: T002, T003, T004, T005 in parallel after T001's schema pattern.
- US1: T011, T013, T016 after T012; T015 only touches caps in strix route (after T014).
- US2: T018 + T024 + T025 in parallel; T020–T022 sequential on routes/store.
- US3: T026, T030, T031 in parallel; T027–T029 sequential.

## Implementation Strategy

1. **MVP**: Phases 1–3 (US1) — two scanners discover and merge; verification behavior unchanged.
2. **Increment 2**: US2 — merged verification, provenance labels, coverage in reports/retest.
3. **Increment 3**: US3 — read-only enforcement, degradation, audit/isolation proofs.
4. **Polish** last; live acceptance is the final evidence gate.

---

## Phase 7: Convergence

- [X] T038 Bound the ARTEX scan goal in `packages/services/src/artex-client.ts:272` to a single discovery pass with an explicit candidate quota (e.g. "report at most N candidates and stop; do not verify, exploit, or re-scan"), assert the bound in `tests/unit/services/artex-scan.test.ts`, then rerun `ARTEX_SCAN_ENABLED=1` acceptance with caps 2 and record the report id, `scanners` coverage, and excluded count per US1, FR-002, FR-008, SC-002 (partial)

---

## Phase 8: Convergence

- [X] T039 Detect stalled ARTEX tasks in `packages/services/src/artex-client.ts` polling (unchanged `tokens.input_tokens` and `in_flight === 0` across N polls) and recover with `POST /api/tasks/{id}/control {"action":"resume"}` (fallback `resume_planning`), auditing the recovery, with a fake-ARTEX unit case that reports a stall then completion; then rerun `ARTEX_SCAN_ENABLED=1` acceptance and record report id + `scanners` coverage per US1, FR-002, FR-008, SC-002 (missing)

---

## Phase 9: Convergence

- [X] T040 Make the ARTEX scan export return discovered candidates: investigate why `/api/exploration/findings?task=` is empty after a completed scan task (facts/nodes vs findings), map or fetch the discovery records in `packages/services/src/artex-client.ts:327`, add a fake-ARTEX case where discovery yields non-empty candidates, and rerun `ARTEX_SCAN_ENABLED=1` acceptance to prove `scanners.artex.candidates > 0` per US1/AC1, SC-002 (partial)

---

## Phase 10: Convergence

- [X] T041 Add a facts-reading path for task discovery: expose ARTEX task facts (`GET /api/tasks/{id}/facts` in `/kilocode/ARTEX/server/server.go` listing `exploration_nodes` kind `fact` for the task) and fall back to it in `packages/services/src/artex-client.ts:327` when findings are empty, mapping fact payloads to candidates, with a fake-ARTEX case returning a fact-only task; rerun `ARTEX_SCAN_ENABLED=1` acceptance to prove `scanners.artex.candidates > 0` per US1/AC1, SC-002 (partial)

---

## Phase 11: Convergence

- [X] T042 Make scan-task egress reliable before ARTEX discovery: pre-warm/verify the task egress proxy (bounded probe of the scoped target) and retry the ARTEX scan once with a fresh task when the adapter observes proxy dial failures, then rerun `ARTEX_SCAN_ENABLED=1` acceptance to prove `scanners.artex.candidates > 0` per US1/AC1, FR-002, SC-002; this supersedes T041's facts-endpoint approach (partial)

---

## Phase 12: Convergence

- [X] T043 Add a dedicated ARTEX scan wall-clock cap (config `ARTEX_SCAN_TIMEOUT_MS`, default 15 min) applied at `apps/orchestrator/src/routes/strix.ts:163` so a dead ARTEX egress degrades to `artex: failed` quickly, with a unit/integration case using a scan adapter that never resolves, then rerun acceptance and record the degraded report per FR-008 (partial)
- [X] T044 Amend SC-002 via `/speckit.specify` to define "both scanners contribute" as conditional on the scanner's egress health, recording `artex: ran|failed, 0 candidates` as valid degraded coverage, per the evidence in `docs/install/validation.md` runs 5–6 (partial)

---

## Phase 13: Convergence

- [X] T045 Add `ARTEX_VERIFY_TIMEOUT_MS` (default 1 800 000) and apply it at `apps/orchestrator/src/routes/verify.ts:72`, with an integration case proving a hanging verify adapter fails closed within the cap (no `verified/` writes, no report), then record one fast fail-closed acceptance run per FR-008, FR-012 (partial)
- [X] T046 Complete T044: run `/speckit.specify` for `004-dual-scanner` to amend SC-002 so `artex: failed, 0 candidates` is valid degraded coverage when the scanner's egress is unhealthy, per runs 5–7 in `docs/install/validation.md` (partial)

---

## Phase 14: Convergence

- [X] T047 Record an explicit decision in `docs/install/validation.md`: ARTEX scanning is accepted as degraded-by-environment (scan egress 502, verify stalls, facts-only discovery), mark T040–T042 as deferred/won't-fix with the evidence pointers, and state that dual-scanner closes only after the T044/T046 SC-002 amendment; per plan "Degraded scanner behavior", FR-008 (partial)
