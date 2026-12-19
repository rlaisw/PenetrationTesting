# Tasks: Install Assessment Packages

**Input**: Design documents from `/specs/002-install-assessment-packages/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, test-plan.md, quickstart.md

**Tests**: Requested (unit, contract, integration, E2E, error matrix).

**Organization**: Tasks are grouped by user story so each install/validation slice is
independently testable.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: parallelizable (different files, no incomplete dependency)
- **[Story]**: US1..US5 from spec.md
- Every task names exact file paths

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Create the `@pt/install` workspace with `package.json` and export in `packages/install/package.json`, `packages/install/src/index.ts`
- [X] T002 [P] Add host-local install layout and ignores in `install/.gitkeep`, `.gitignore`
- [X] T003 [P] Scaffold installer scripts in `scripts/install/install-cybermes.sh`, `scripts/install/install-strix.sh`, `scripts/install/install-artex.sh`, `scripts/install/apply-egress.sh`, `scripts/install/rollback.sh`
- [X] T004 [P] Create the pinned manifest template in `install/manifest.example.json` (Cybermes `657b5b2` v3.5.1, Strix `394a652` 1.8.1, ARTEX `0.7.1` digest placeholder)
- [X] T005 [P] Extend env example with `CYBERMES_MCP_COMMAND`, `STRIX_COMMAND`, `ARTEX_URL`, `ARTEX_TOKEN`, `EGRESS_BRIDGE`, `LLM_HOST` in `config/.env.example`
- [X] T006 [P] Add `install:readiness` and `install:verify` scripts in `package.json`
- [X] T007 [P] Create install docs skeleton in `docs/install/README.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: No story starts until these are green.

- [X] T008 Implement manifest loading, schema validation, and pin checks in `packages/install/src/manifest.ts` per `data-model.md: Installation manifest.manifest_id`, `data-model.md: Installation manifest.created_at`, `data-model.md: Installation manifest.operator`, `data-model.md: Installation manifest.components`, `data-model.md: ComponentPin.name`, `data-model.md: ComponentPin.source`, `data-model.md: ComponentPin.revision`, `data-model.md: ComponentPin.version`, `data-model.md: ComponentPin.checksum`, `data-model.md: ComponentPin.image_digest`, `data-model.md: ComponentPin.license`, `data-model.md: ComponentPin.transports`, `data-model.md: ComponentPin.ports`, `data-model.md: ComponentPin.lanes`, `data-model.md: ComponentPin.secret_refs`
- [X] T009 Implement readiness collection and verdict in `packages/install/src/readiness.ts` per `data-model.md: Readiness report.report_id`, `data-model.md: Readiness report.generated_at`, `data-model.md: Readiness report.verdict`, `data-model.md: Readiness report.checks`, `data-model.md: Readiness report.blocking_reasons`, `data-model.md: ReadinessCheck.component`, `data-model.md: ReadinessCheck.check`, `data-model.md: ReadinessCheck.status`, `data-model.md: ReadinessCheck.detail`
- [X] T010 Implement the install/transport/package/policy error taxonomy in `packages/install/src/errors.ts`
- [X] T011 [P] Unit tests for manifest validation and pin refusal in `tests/unit/install/manifest.test.ts`
- [X] T012 [P] Unit tests for readiness verdict and blocking reasons in `tests/unit/install/readiness.test.ts`
- [X] T013 [P] Contract tests for manifest, readiness, and egress schemas in `tests/contract/install/schemas.test.ts`
- [X] T014 [P] Build fake package harness (MCP child, `strix` executable, ARTEX HTTP) in `tests/fixtures/fake-cybermes-mcp.mjs`, `tests/fixtures/fake-strix.mjs`, `tests/fixtures/fake-artex.ts`
- [X] T015 Wire package commands/URLs/tokens and bridge settings through config in `apps/orchestrator/src/config.ts`, `apps/gateway/src/config.ts`
- [X] T016 Implement the installer command runner with dry-run/exec in `packages/install/src/runner.ts`

**Checkpoint**: manifest, readiness, errors, fakes, config, and runner are green.

---

## Phase 3: User Story 1 - Install and start the live assessment stack (Priority: P1)

**Goal**: Pinned installers bring up Cybermes, Strix, and ARTEX and readiness goes green.

**Independent Test**: Installer dry-run first, then live install on the host; readiness verdict is `ready` and every component check passes.

### Tests for User Story 1

- [X] T017 [P] [US1] Integration test for installer dry-run output and zero host changes in `tests/integration/install/dry-run.test.ts`
- [X] T018 [P] [US1] Playwright installer dry-run journey in `tests/e2e/install/install-dry-run.spec.ts`

### Implementation for User Story 1

- [X] T019 [US1] Implement pinned Cybermes build/verify in `scripts/install/install-cybermes.sh` (Go binary, version, MCP doctor)
- [X] T020 [US1] Implement pinned Strix pipx install and sandbox pre-pull in `scripts/install/install-strix.sh`
- [X] T021 [US1] Implement pinned ARTEX GHCR compose install and loopback check in `scripts/install/install-artex.sh`
- [X] T022 [US1] Implement component readiness probes in `packages/install/src/probes.ts` per `data-model.md: ReadinessCheck.component`, `data-model.md: ReadinessCheck.check`, `data-model.md: ReadinessCheck.status`, `data-model.md: ReadinessCheck.detail`
- [X] T023 [US1] Gate live mode on a `ready` report in `apps/orchestrator/src/server.ts`, `apps/gateway/src/server.ts`
- [X] T024 [US1] Write the install runbook with exact pinned commands in `docs/install/install.md`
- [X] T025 [US1] Wire `npm run install:readiness` to write/read `install/readiness.json` in `packages/install/src/cli.ts`

**Checkpoint**: US1 installs and reports readiness independently.

---

## Phase 4: User Story 2 - Production identity and secrets (Priority: P1)

**Goal**: Entra + rotated secrets start cleanly; package secrets are referenced, never embedded.

**Independent Test**: Production start with valid Entra/secrets succeeds; fake auth, defaults, or missing package tokens refuse live mode.

### Tests for User Story 2

- [X] T026 [P] [US2] Unit tests for secret reference loading and redaction in `tests/unit/install/secrets.test.ts`
- [X] T027 [P] [US2] Integration test for production preflight refusal in `tests/integration/install/production-gate.test.ts`

### Implementation for User Story 2

- [X] T028 [US2] Implement secret reference resolution/redaction in `packages/install/src/secrets.ts`
- [X] T029 [US2] Extend production preflight to package tokens and LLM keys in `packages/install/src/preflight.ts`
- [X] T030 [US2] Implement secret rotation helper in `scripts/install/rotate-secrets.sh`
- [X] T031 [US2] Document identity/secrets setup in `docs/install/identity.md`

**Checkpoint**: Production refuses unsafe config and resolves only referenced secrets.

---

## Phase 5: User Story 3 - Run a real engagement (Priority: P2)

**Goal**: CliStrix and ArtexClient drive a real recon → scan → verify → report on the lab target.

**Independent Test**: With fakes, the transports map output to the correct lanes and verified export only; gated live acceptance produces ≥1 verified finding.

### Tests for User Story 3

- [X] T032 [P] [US3] Unit tests for Strix `vulnerabilities.json` parsing and failure modes in `tests/unit/services/strix-cli.test.ts`
- [X] T033 [P] [US3] Contract tests for ArtexClient auth/task/export payloads in `tests/contract/artex/client.test.ts`
- [X] T034 [P] [US3] Integration test for CliStrix lane mapping in `tests/integration/packages/cli-strix.test.ts`
- [X] T035 [P] [US3] Integration test for ARTEX success/failure export in `tests/integration/packages/artex.test.ts`
- [ ] T036 [P] [US3] Gated live acceptance E2E in `tests/e2e/install/acceptance.spec.ts`

### Implementation for User Story 3

- [X] T037 [US3] Implement `CliStrix` spawn/parse/timeout/lane mapping in `packages/services/src/strix-cli.ts` per `data-model.md: Adapter run.run_id`, `data-model.md: Adapter run.slug`, `data-model.md: Adapter run.phase`, `data-model.md: Adapter run.package`, `data-model.md: Adapter run.transport`, `data-model.md: Adapter run.status`, `data-model.md: Adapter run.started_at`, `data-model.md: Adapter run.finished_at`, `data-model.md: Adapter run.output_hash`, `data-model.md: Adapter run.error`
- [X] T038 [US3] Implement `ArtexClient` JWT auth, task create/poll, verified export in `packages/services/src/artex-client.ts` per `data-model.md: Package task.task_id`, `data-model.md: Package task.slug`, `data-model.md: Package task.company`, `data-model.md: Package task.state`, `data-model.md: Package task.turbo`, `data-model.md: Package task.findings_exported`, `data-model.md: Package task.started_at`, `data-model.md: Package task.finished_at`
- [X] T039 [US3] Wire CliStrix/ArtexClient into the orchestrator in `apps/orchestrator/src/server.ts`, `apps/orchestrator/src/routes/strix.ts`, `apps/orchestrator/src/routes/verify.ts`
- [X] T040 [US3] Implement hint mapping validation and lane enforcement in `packages/services/src/hint-map.ts` per `data-model.md: Hint mapping.package`, `data-model.md: Hint mapping.source_ref`, `data-model.md: Hint mapping.parser`, `data-model.md: Hint mapping.lane`, `data-model.md: Hint mapping.hint_count`, `data-model.md: Hint mapping.output_hash`
- [X] T041 [US3] Add the local lab target compose and scope fixture in `tests/fixtures/lab-target.compose.yml`, `tests/fixtures/lab-scope.json`
- [X] T042 [US3] Implement the acceptance runner in `scripts/install/acceptance.sh` per `data-model.md: Acceptance run.slug`, `data-model.md: Acceptance run.target`, `data-model.md: Acceptance run.phases`, `data-model.md: Acceptance run.report_id`, `data-model.md: Acceptance run.verified_count`, `data-model.md: Acceptance run.audit_verdict`, `data-model.md: Acceptance run.isolation_checks`
- [X] T043 [US3] Map package failures to the error taxonomy in `packages/services/src/errors.ts`

**Checkpoint**: Real transports work with fakes; gated live acceptance is runnable.

---

## Phase 6: User Story 4 - Verify package and egress isolation (Priority: P2)

**Goal**: Sandbox/worker egress is scope-bounded; ARTEX stays loopback-only; Cybermes is offline.

**Independent Test**: Non-loopback scan finds no ARTEX ports; Cybermes makes no outbound connection; non-scope target blocked.

### Tests for User Story 4

- [X] T044 [P] [US4] Unit tests for bridge rules including LLM host and wildcard rejection in `tests/unit/egress/bridge.test.ts`
- [ ] T045 [P] [US4] Integration test for egress apply/cleanup with stubbed nft in `tests/integration/install/egress.test.ts`
- [X] T046 [P] [US4] Isolation E2E script for port scan/Cybermes egress in `tests/e2e/install/isolation.spec.ts`

### Implementation for User Story 4

- [X] T047 [US4] Implement bridge egress plans (scope + LLM host, cleanup) in `apps/orchestrator/src/runtime/egress.ts`, `scripts/install/apply-egress.sh` per `data-model.md: Egress plan.bridge`, `data-model.md: Egress plan.allowed_targets`, `data-model.md: Egress plan.llm_host`, `data-model.md: Egress plan.applied_at`, `data-model.md: Egress plan.cleanup`
- [X] T048 [US4] Join the Strix sandbox and ARTEX workers to the assessment bridge in `apps/orchestrator/src/runtime/containers.ts`, `scripts/install/install-strix.sh`
- [X] T049 [US4] Implement loopback verification (external port check) in `scripts/install/verify-loopback.sh`
- [X] T050 [US4] Implement the Cybermes no-egress probe in `packages/install/src/probes.ts`
- [X] T051 [US4] Enforce one ARTEX company per slug in `packages/services/src/artex-client.ts`

**Checkpoint**: Isolation and egress are demonstrable, not assumed.

---

## Phase 7: User Story 5 - Live assistant and rollback (Priority: P3)

**Goal**: Dify works against the live stack, and rollback is clean and data-safe.

**Independent Test**: Chat/intake use the live Gateway; rollback stops containers/ports while preserving volumes.

### Tests for User Story 5

- [X] T052 [P] [US5] Integration test for rollback behavior and volume policy in `tests/integration/install/rollback.test.ts`
- [ ] T053 [P] [US5] E2E rollback journey in `tests/e2e/install/rollback.spec.ts`

### Implementation for User Story 5

- [X] T054 [US5] Implement rollback with volume preservation and explicit purge in `scripts/install/rollback.sh` per `data-model.md: Rollback record.stopped`, `data-model.md: Rollback record.volumes_preserved`, `data-model.md: Rollback record.purge_requested`, `data-model.md: Rollback record.ports_closed`, `data-model.md: Rollback record.artifacts_kept`
- [X] T055 [US5] Wire live Dify mode and service key reference in `apps/gateway/src/routes/chat.ts`, `docs/install/dify-live.md`
- [X] T056 [US5] Make readiness report live mode unavailable after rollback in `packages/install/src/readiness.ts`

**Checkpoint**: Assistant works live and rollback is safe.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T057 [P] Update `BUILD.md`, `README.md`, `AGENTS.md` with live install commands and package versions
- [X] T058 [P] Add CI fake-package job and gated live job in `.github/workflows/ci.yml`
- [X] T059 [P] Record licenses (Apache-2.0, AGPL-3.0) and dependency audit in `docs/install/licenses.md`
- [X] T060 [P] Update test evidence with install/readiness/acceptance results in `docs/test-evidence.md`
- [ ] T061 Run the `quickstart.md` install → readiness → acceptance → rollback validation and record gaps in `docs/install/validation.md`

---

## Dependencies & Execution Order

- Setup → Foundational → stories.
- US1 and US2 are P1 and parallel after Foundational.
- US3 depends on US1 (packages installed) and US2 (secrets).
- US4 depends on US1/US3 (running packages).
- US5 depends on US1/US3.
- Polish after required stories.

## Parallel Opportunities

- Setup: T002–T007.
- Foundational: T011–T014 are parallel test/harness work.
- US1 tests T017–T018 parallel; installers T019–T021 parallel.
- US3 unit/contract tests T032–T036 parallel; CliStrix and ArtexClient T037–T038 parallel.
- US4 tests T044–T046 parallel.

## Implementation Strategy

**MVP**: Phases 1–2 + US1 (install + readiness). Then US2, US3 (real run), US4
(isolation), US5 (assistant/rollback), Polish. Keep live-package tests gated so the
fake suite stays deterministic in CI.

## Notes

- Every package command, URL, and token is a reference; never inline a secret.
- Gated live tests require `LIVE_PACKAGES=1` and the local lab target.
- Commit after each task or logical group.

## Phase 9: Convergence

- [X] T062 Add ARTEX LLM-key and authenticated task/company checks to readiness so live mode cannot be `ready` without them per FR-009 and SC-002 (partial) in `packages/install/src/probes.ts`, `packages/install/src/readiness.ts`
- [X] T063 Implement the real ARTEX task contract (`description`, `goal`, `company_ids`, `turbo:false`, `/api/tasks/{id}/outcome`) and verified export per FR-004, FR-005, and FR-010 (partial) in `packages/services/src/artex-client.ts`
- [X] T064 Make the Strix installer reproducible: install the pinned git commit or an available PyPI version instead of the nonexistent `1.8.1` per FR-001 (contradicts) in `scripts/install/install-strix.sh`
- [X] T065 Pin and verify the ARTEX GHCR image digest in the manifest and readiness per the plan ARTEX decision (contradicts) in `install/manifest.example.json`, `packages/install/src/probes.ts`
- [X] T066 Require egress enforcement (or an explicit audited deferral) for live mode so `EGRESS_MODE=off` cannot be `ready` per FR-006, FR-011, and SC-005 (partial) in `packages/install/src/probes.ts`, `apps/orchestrator/src/server.ts`
- [X] T067 Add ARTEX login and JWT refresh-on-401 so long-running verification survives token expiry per the adapter decision (partial) in `packages/services/src/artex-client.ts`
- [X] T068 Detect user-level Go (or fail with a clear message) in the Cybermes installer per FR-001 (partial) in `scripts/install/install-cybermes.sh`
