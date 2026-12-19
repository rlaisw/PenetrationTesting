# Tasks: Enable Cybermes and ARTEX Roles

**Input**: Design documents from `/specs/003-cybermes-artex-roles/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/role-verification.md, test-plan.md

**Tests**: Included — the feature request explicitly asks for unit and E2E test cases, and `test-plan.md` defines 44 cases.

**Organization**: Phases follow the spec's user stories; each story is independently testable. Paths are repository-relative.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: different files, no dependency on an incomplete task
- **[Story]**: US1, US2, US3 as defined in `spec.md`

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Shared building blocks used by every story.

- [X] T001 Extend the package error taxonomy with `auth_failed`, `transport_error`, `bad_response`, `not_ready`, `tool_not_allowed`, `guidance_unavailable` in `packages/services/src/errors.ts` (code + stable message, no upstream payloads)
- [X] T002 [P] Add a role-readiness test suite for the new checks in `tests/unit/install/roles-readiness.test.ts` covering `data-model.md: ReadinessReport.verdict`, `checks[].status` (`pass|fail|skip`) and mandatory-role behavior (ARTEX mandatory, Cybermes advisory)
- [X] T003 [P] Add failing-mode fixtures: ARTEX `cannot_confirm`/malformed/401 responses in `tests/fixtures/fake-artex.ts`, non-allowlisted tool in `tests/fixtures/fake-cybermes.mjs`
- [X] T004 [P] Extend `packages/contracts/schemas/report-manifest.schema.json` with `excluded_unverified` (integer ≥ 0) and `guidance.available` (boolean); regenerate types with `npm run build:contracts`
- [X] T005 [P] Document role enablement (env keys, readiness gate, restart) in `docs/install/install.md`, linking `quickstart.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Enforcement and plumbing that every story relies on. **No story work starts before this phase is complete.**

- [X] T006 Add startup validation in `apps/orchestrator/src/server.ts`: in live mode require the ARTEX verify adapter and `ReadinessReport.verdict === "ready"` (`data-model.md: ReadinessReport.verdict`), refusing to boot with a stable `not_ready` reason
- [X] T007 Add a shared role-status resolver in `apps/orchestrator/src/config.ts` that reports, per `data-model.md: PackageRole`, `enabled`, `mandatory` (ARTEX true; Cybermes/Strix false) and `write_lane`
- [X] T008 [P] Add unit coverage for the taxonomy and resolver in `tests/unit/services/roles-config.test.ts` (no secrets in messages; `data-model.md: PackageRole.enabled`)
- [X] T009 [P] Add contract test for the extended manifest in `tests/contract/install/report-manifest-roles.test.ts` (`data-model.md: Report.excluded_unverified`, `Report.guidance`)

**Checkpoint**: readiness/live gate and manifest contract are stable; story work can proceed.

---

## Phase 3: User Story 1 - Operator enables the live package roles (Priority: P1) 🎯 MVP

**Goal**: Enable Cybermes/ARTEX via documented configuration, prove readiness, and refuse live mode when a mandatory role is unavailable.

**Independent Test**: With env set and ARTEX healthy, readiness is `ready` and the stack starts with live adapters; with ARTEX missing/tokenless, startup fails with a named reason.

- [X] T010 [P] [US1] Write unit cases in `tests/unit/install/roles-readiness.test.ts` for: ARTEX `fail` ⇒ `blocked`; Cybermes `fail` + ARTEX `pass` ⇒ `ready`; missing `ARTEX_TOKEN` ⇒ `not_ready` (`data-model.md: ReadinessReport.checks[].component`)
- [X] T011 [US1] Implement the per-role probes in `packages/install/src/probes.ts`: Cybermes tool-allowlist count, ARTEX verification capability (`/api/exploration/findings` access), and mandatory marking used by the live gate
- [X] T012 [US1] Enforce the live gate in `apps/orchestrator/src/server.ts` so a non-ready or ARTEX-less environment exits before serving (audited `not_ready`; no run)
- [X] T013 [P] [US1] Add integration case for degraded readiness in `tests/integration/packages/live-gate.test.ts`: start with `verdict: not_ready` ⇒ app refuses live mode, zero adapter calls
- [X] T014 [P] [US1] Add E2E journey E-02 in `tests/e2e/install/roles-live-gate.spec.ts`: degraded readiness blocks live start and the operator sees the failure reason
- [X] T015 [US1] Update `config/.env.example` with the role keys and inline comments (values never committed), matching `quickstart.md` §1

**Checkpoint**: MVP — roles can be enabled and the readiness gate is provable.

---

## Phase 4: User Story 2 - Assistant run uses Cybermes and ARTEX end-to-end (Priority: P1)

**Goal**: A run produces verified-only findings; Cybermes guidance is advisory; verification failures are excluded and counted.

**Independent Test**: With fakes, run scope → recon → scan → verify → report; report holds only verified findings plus `excluded_unverified`; a `cannot_confirm` finding never appears.

- [X] T016 [P] [US2] Write unit cases in `tests/unit/services/artex-client.test.ts` for `auth_failed`, `transport_error`, `bad_response`, and `data-model.md: VerifiedFinding.status` mapping (`verified` ↔ `retest_status: still-reproducible`, `cannot_confirm` ↔ `cannot-confirm`)
- [X] T017 [P] [US2] Write unit cases in `tests/unit/services/cybermes-allowlist.test.ts` for allowlisted-only SOP tools and refusal of a non-allowlisted tool (`tool_not_allowed`), plus binary-missing ⇒ `not_ready`
- [X] T018 [US2] Rework `packages/services/src/artex-client.ts` to return `Result` errors with the taxonomy and to persist `status: verified | cannot_confirm` plus reproduction evidence reference (`data-model.md: VerifiedFinding.reproduction`, `VerifiedFinding.status`)
- [X] T019 [US2] Enforce the Cybermes allowlist and degraded outcomes in `packages/services/src/mcp-cybermes.ts` (`tool_not_allowed` per call; `guidance_unavailable` on MCP failure; SOP hints still written for in-scope targets only — `data-model.md: Hint.source_package`)
- [X] T020 [US2] Map adapter failures in `apps/orchestrator/src/routes/verify.ts`: `failRun` + audited reason, never write `verified/`, return 502/504 per `contracts/role-verification.md`; do not persist `cannot_confirm` as a report finding
- [X] T021 [US2] Handle Cybermes degradation in `apps/orchestrator/src/routes/sop.ts`: audit `guidance_unavailable`, return degraded success, and never block the run
- [X] T022 [US2] Build verified-only reports in `packages/store/src/report.ts` + `apps/orchestrator/src/routes/reports.ts`: filter to verified, set `excluded_unverified` count (`data-model.md: Report.excluded_unverified`), `guidance.available` (`Report.guidance`), and keep the folder immutable
- [X] T023 [P] [US2] Add integration case `tests/integration/packages/roles-happy.test.ts`: full phase chain with fake adapters; assert only verified findings, manifest counts, and correlation ID in audit
- [X] T024 [P] [US2] Add integration cases `tests/integration/packages/roles-partial.test.ts`: mixed verified/`cannot_confirm`, duplicate hints keep latest verified (`data-model.md: VerifiedFinding.origin_hint_id`)
- [X] T025 [P] [US2] Add integration failure cases `tests/integration/packages/roles-failures.test.ts`: ARTEX down, ARTEX timeout, malformed payload, Cybermes down → expected codes and zero `verified/` writes
- [X] T026 [P] [US2] Add E2E E-03/E-04 in `tests/e2e/install/roles-report.spec.ts`: progress visible, report link only after verify, report shows verified-only + excluded count
- [X] T027 [US2] Extend `scripts/install/acceptance.sh` to assert every report finding has a verification record and print `excluded_unverified` (opt-in live path, E-08)

**Checkpoint**: an enabled run produces a verified-only report and degrades correctly.

---

## Phase 5: User Story 3 - Role write boundaries are enforced and auditable (Priority: P2)

**Goal**: Prove single-writer lanes, phase/scope gating, cross-user isolation, and audit-before-action for the enabled roles.

**Independent Test**: Inspect one run: Cybermes only in `hints/sop/`, Strix only in `hints/{recon,scan}/`, ARTEX only in `verified/`; every decision has a preceding audit entry; cross-user reads are denied.

- [X] T028 [P] [US3] Add unit cases in `tests/unit/store/role-lanes.test.ts` for lane writes (`data-model.md: PackageRole.write_lane`) and audit ordering (`data-model.md: Hint.source_package`)
- [X] T029 [US3] Restrict ARTEX writes to `verified/` and reject out-of-scope findings before persistence in `apps/orchestrator/src/routes/verify.ts` (`invalid_output`, audited)
- [X] T030 [US3] Add explicit audit entries for `tool_not_allowed`, `guidance_unavailable`, `not_ready`, and verification failures in `apps/orchestrator/src/routes/{sop,verify}.ts` and `apps/orchestrator/src/server.ts`, before the affected action
- [X] T031 [P] [US3] Add integration cases `tests/integration/packages/roles-audit-boundaries.test.ts`: phase order (`verify` before `scan`), scope mismatch, concurrent run, rate limit, and audit-store failure (`audit_unavailable`, adapter not called)
- [X] T032 [P] [US3] Add cross-user integration case `tests/integration/packages/roles-cross-user.test.ts`: user B cannot read user A's hints/verified/report (403/404, audited)
- [X] T033 [P] [US3] Add E2E E-05/E-06 in `tests/e2e/install/roles-boundaries.spec.ts`: chat cannot bypass approval/phase gates; cross-user report access denied

**Checkpoint**: role boundaries and audit trail are provable without trusting the assistant.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T034 [P] Run `npm run build:contracts && npm run lint && npm run typecheck` and fix regressions from the schema/type changes
- [X] T035 [P] Run `npm run test` (unit + contract + integration + perf) and `npm run test:e2e` with the apps up; record results in the feature dir
- [X] T036 Verify no secret/path leakage: grep new error paths and audit reasons; confirm `install/*.env` values never appear in artifacts (FR-010)
- [X] T037 Update `docs/install/validation.md` and `BUILD.md` adapter notes to reflect enabled Cybermes/ARTEX roles and the mandatory-ARTEX gate
- [X] T038 Run `npm run verify:audit -- data/<slug>/audit/audit.jsonl` on the acceptance workspace and attach the verdict to the report evidence

---

## Dependencies & Execution Order

- **Setup (T001–T005)** → **Foundational (T006–T009)** → stories.
- **US1** depends on T006 (live gate) and T011 (probes); it is the MVP and must ship before US2's live path is meaningful.
- **US2** depends on US1's readiness (report-producing runs require ARTEX ready) and on T003 fixtures; T018–T022 are sequential (adapter → route → report).
- **US3** depends on US2's write paths (T018–T022); T029/T030 extend those same files.
- Polish runs after the chosen stories; T035 requires the stack running for E2E.

## Parallel Execution Examples

- Setup: T002, T003, T004, T005 can run together (distinct files).
- US1: T010 + T013 + T014 in parallel after T011/T012; T015 independent.
- US2: T016 + T017 in parallel; T023 + T024 + T025 + T026 in parallel once T022 lands.
- US3: T028 + T031 + T032 + T033 in parallel after T029/T030.

## Implementation Strategy

1. **MVP**: Phase 1–3 (US1) — roles enabled, readiness gate proven, no scanning behavior change.
2. **Increment 2**: US2 — verification end-to-end and verified-only reporting.
3. **Increment 3**: US3 — boundary/audit enforcement and cross-user proofs.
4. **Polish** last; each increment is demoable on the lab target without touching the Dify app.

---

## Phase 7: Convergence

- [X] T039 Base `guidance.available` on a successful SOP phase (audit `sop.start` allow or a recorded SOP run) instead of "any SOP hint exists", in `apps/orchestrator/src/routes/reports.ts`; extend `tests/integration/packages/roles-sop.test.ts` with a zero-hint success case per `data-model.md: Report.guidance` (partial)
- [X] T040 Count `excluded_unverified` as scan hints with no verified finding (deduped by `hint_id`, `cannot-confirm` included once) in `apps/orchestrator/src/routes/reports.ts`, covering hints ARTEX never returns (`packages/services/src/artex-client.ts:222`) per FR-005 / `data-model.md: Report.excluded_unverified` (partial)
- [X] T041 Add integration coverage for the missing verify adapter path (503 `not_ready` with `phase.deny:verify` audit) and `FAKE_ADAPTERS=1` isolation in `tests/integration/packages/roles-failures.test.ts` per `contracts/role-verification.md` / test-plan I-03, I-11 (partial)
- [X] T042 Add tests for duplicate-hint dedupe (single record, latest verified wins), secret redaction in adapter error messages, and restart reproducibility in `tests/integration/packages/roles-guardrails.test.ts` + `tests/unit/services/artex-client.test.ts` per test-plan U-07, U-16, I-10 (partial)
- [X] T043 Run the live acceptance path (`LIVE_PACKAGES=1 scripts/install/acceptance.sh` with a DVWA lab target) and record the report id, `excluded_unverified`, and audit verdict as feature evidence per test-plan E-08 / SC-002, SC-003 (partial)

---

## Phase 8: Convergence

- [X] T044 Publish retest reports with verified-only findings plus `excluded_unverified` and `guidance.available` in `apps/orchestrator/src/routes/retest.ts` (filter `retest_status === 'cannot-confirm'`, compute excluded from scan hints), and assert it in the retest integration test per FR-005 / FR-012 (partial)
- [X] T045 Make the retest publish audit fail closed in `apps/orchestrator/src/routes/retest.ts` by using `auditOrFail` before `publishReportAt`, per FR-008 (partial)
- [X] T046 Bound live verification so acceptance completes: cap hints sent to ARTEX per verify (or raise `RUN_TIMEOUT_MS`), then rerun `LIVE_PACKAGES=1 scripts/install/acceptance.sh` and record report id, `excluded_unverified`, and audit verdict per SC-002, SC-003, T043 (partial)

---

## Phase 9: Convergence

- [X] T047 Complete the live acceptance with a budget above the observed ARTEX duration (`RUN_TIMEOUT_MS=5400000`, 90 min, plus `ARTEX_MAX_HINTS=6`, fresh `DATA_ROOT`), then record the report id, `excluded_unverified`, and audit verdict per SC-002, SC-003, T043/T046; if ARTEX still outlives the budget, convert `/artex/verify` to submit-and-poll before rerunning (partial)

---

## Phase 10: Convergence

- [X] T048 Document `ARTEX_MAX_HINTS` and scanner hint normalization in `config/.env.example`, `specs/003-cybermes-artex-roles/quickstart.md`, and `docs/install/install.md` so the enabled, reproducible state matches the code per FR-011 / plan "Role Enablement" (partial)
- [X] T049 Persist the successful acceptance evidence (report `184e5967-642a-41ea-99b1-1484f7e4504d`, `excluded_unverified: 4`, audit chain OK) in `docs/test-evidence.md` instead of only `/tmp/pt-accept7` per test-plan E-08 / SC-002, SC-003 (partial)

---

## Phase 11: Convergence

- [X] T050 Normalize hint and finding targets with `hintHost()` before scope checks, writes, and matching in `apps/orchestrator/src/routes/sop.ts` and `apps/orchestrator/src/routes/retest.ts` (URL / host:port forms), with a retest integration case proving an `http://`-shaped hint is kept rather than silently dropped, per FR-003, FR-009, FR-013 (partial)

---

## Phase 12: Convergence

- [X] T051 Apply the `ARTEX_MAX_HINTS` cap with scan-first ordering to retest verification in `apps/orchestrator/src/routes/retest.ts:145`, and add a retest integration case asserting the adapter receives only capped, scan-prioritized hints, per FR-012, SC-002, plan "Role Enablement" (partial)

---

## Phase 13: Convergence

- [X] T052 Compute retest `excluded_unverified` from all stored scan hints rather than the capped verify list in `apps/orchestrator/src/routes/retest.ts:201`, and add a case where the cap is smaller than the scan hint count so the excluded total stays accurate, per FR-005 / `data-model.md: Report.excluded_unverified` (partial)

---

## Phase 14: Convergence

- [X] T053 Classify retest status against all stored hints (`orderedHints`) instead of the capped verify list in `apps/orchestrator/src/routes/retest.ts:184`, so a finding whose hint is outside the cap is `cannot-confirm`, not `fixed`; add a case where the cap excludes a matching hint, per FR-013, FR-005 (partial)

---

## Phase 15: Convergence

- [X] T054 Add fail-closed `phase.start:recon`, `phase.start:scan`, and `phase.start:verify` audit entries (via `auditOrFail`) before each adapter call in `apps/orchestrator/src/routes/retest.ts`, mirroring the initial path, and assert them in the retest integration test per FR-008 (partial)
