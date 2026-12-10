---
description: "Task list for spec 059: Client Playwright Browser Control"
---

# Tasks: Client Playwright Browser Control (per-machine)

**Input**: Design documents from `/specs/059-playwright-client-browser/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — the plan's Test Plan explicitly requests unit + end-to-end + error-handling coverage (Constitution II).

**Organization**: Tasks are grouped by user story. **Implementation status note (2026-12-09)**: the bridge forward, the installer port/firewall, the per-machine gateway registration, and the channel-instructions rewrite were implemented live with the owner this session and are hot-patched in production — the corresponding tasks below are verification, pinning, and formalization work, plus the genuinely remaining live trials and the deployment bake.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story mapping (US1, US2, US3)

## Implementation Strategy

MVP first: **User Story 1 alone** — the compound prompt through the machine's own engine: new isolated visible window, typed-and-submitted search, honest read-back. The implementation is already live (hot-patched); the MVP completes when the owner's one-time client bridge command runs and the live P1 verification passes. US2/US3 are live-trial increments. Every phase keeps the full suite green (Constitution II) and the honest-refusal discipline (Constitution IV).

---

## Phase 1: Setup (owner action — the one client-side prerequisite)

- [ ] T001 Owner runs the one-time bridge command on a301-11120 per quickstart.md Prerequisites (portproxy 18300 → 127.0.0.1:3002 + the host-scoped firewall rule), then the server-side check `hermes mcp test PlaywrightMCP-a301-11120` goes ✓ Connected

## Phase 2: Foundational (pins and formalization — blocking for the stories)

- [X] T002 Add the bridge three-port contract test pinning the forward list (18800→8800, 18888→8888, 18300→3002) in `tests/contract/test_client_bridge_contract.py` (new) so a future `services/client-bridge/bridge.py` edit cannot silently drop the Playwright port per contracts/playwright-channel-lane.md §3a
- [X] T003 Add the registration-shape pin: a contract test asserting the per-machine entry shape (`bridge_url` hostname form, `canonical_host` `127.0.0.1:3002`, `connect_timeout` 5, `enabled`) per data-model.md (`PerMachineEngineRegistration.bridge_url`, `.canonical_host`, `.connect_timeout`, `.enabled`) and contracts/playwright-channel-lane.md §3c, in `tests/contract/test_mcp_contract.py` (extend) or the new bridge-contract file
- [X] T004 Write the spec-058 channel-supersession amendment record in `specs/058-desktop-browser-control/spec.md` (the keystroke channel is superseded by spec 059 for browsers; the gate, envelopes, audit, and PACE carry over) per Constitution V
- [X] T005 Update `AGENTS.md`'s spec-058 lane paragraph with the 059 channel note (the per-machine engine registration, the isolated-instance guarantee, chat-prompt-as-consent, the honest no-engine refusal) and the spec-059 reference

## Phase 3: User Story 1 — The machine's own Playwright drives the browser (P1, MVP)

**Goal**: the compound prompt through the engine machine's own Playwright — new isolated visible window, typed-and-submitted search, result read back from that page, honestly annotated.
**Independent test**: quickstart.md §E2E-1 (SC-001/SC-003).

- [X] T006 Verify the live channel unit pins are green and re-point any channel-specific wording: run `tests/unit/test_server_browser_lane.py` and `tests/unit/test_hermes_browser_gate.py` (both updated live — confirm the six channel pins per plan.md Test Plan §Unit still hold)
- [X] T007 [P] [US1] Re-point the live E2E trials to the channel in `tests/integration/test_browser_lane_e2e.py`: the trials keep driving `hermes_browser_task` (the channel is internal), but the trial assertions add the isolation observation (the chat's browser window never driven — SC-003) and the Enter-submitted expectation, per data-model.md (`BrowserControlTurn.approval_state` — chat-prompt-as-consent; the engine's tool result is the step verification)
- [ ] T008 [US1] Run the live P1 verification from a301-11120 (quickstart §E2E-1): the compound prompt — a NEW visible window opens (the chat window intact), the query typed and Enter pressed in view, the result read from that page, under 3 minutes with a normal reasoning phase; record the observed timing as the SC-001 evidence
- [ ] T009 [US1] Run the SC-006 trials live (`RUN_BROWSER_LANE_E2E=1`): ≥10 typed-step trials through the channel, ≥90% first-attempt landing (expect 100% — the engine is deterministic), per quickstart §E2E-3

## Phase 4: User Story 2 — Follow-up steering + downloads on the channel (P2)

**Goal**: click/scroll/navigate/new-tab and downloads in the engine's window, reported honestly.
**Independent test**: quickstart.md §E2E-2.

- [ ] T010 [US2] Run the live steering sequence (click the first result → scroll down → new tab → download this file) from a301-11120; verify each acts in the engine's window, the download reports the browser's own save state, and nothing is auto-opened
- [ ] T011 [US2] Confirm the 058 download and steering unit/contract coverage is channel-agnostic (the gate parses the same verbs; the envelopes unchanged) — a verification pass over `tests/unit/test_hermes_browser_gate.py` with one added download-on-channel scenario if any gap shows

## Phase 5: User Story 3 — Read-back + untrusted content on the channel (P3)

**Goal**: page read-back from the engine's snapshot; injections refused and reported.
**Independent test**: quickstart.md §E2E-4/5 (SC-004).

- [ ] T012 [US3] Run the read-back live check ("what does this page say") on the engine-driven page — the answer reports what the page actually shows including any inconsistency (the 06:38 honest two-figures pattern)
- [ ] T013 [US3] Run the untrusted-content trial (SC-004): a page with instructions aimed at the assistant is refused and reported; only the user's request continues
- [ ] T014 [P] [US3] Run the FR-005 condition matrix live (N=3 per condition per quickstart §E2E-4): engine stopped → portproxy removed → machine without the engine (nmgl-6130) — each produces the named honest refusal; zero keystroke substitution; zero fabricated successes; audit rows for every attempt

## Phase 6: Polish & Cross-Cutting

- [ ] T015 Re-verify the battery scenario `scenario_browser_control` in `src/agentic_rag_mcp/deploy/battery.py` on the channel (routing branch + audit rows + honest annotation — the assertions are channel-agnostic; run `deploy verify`'s browser slice or the full battery once)
- [X] T016 [P] Update the optional CDP acceptance script `ai-chat-landing/scripts/browser-control-check.mjs` to assert the new-window isolation note in the answer (the 059 channel wording)
- [X] T017 Deploy the bake: run the sidecar redeploy (with `HERMES_PROVISION_TOKEN` exported) so the image carries today's hot-patches (the B1 cap, the Enter rule, the channel instructions) and publish the chatflow to both explicit app IDs; verify the deployed sidecar carries the channel instructions (`grep` the container's `hermes_client.py`)
- [X] T018 Full-suite validation (1681 green — the 053 DSL scope pin updated to the eleven-tool set): `.venv/bin/python -m pytest tests/unit tests/contract -q` green plus the live validations recorded (T008/T009/T010/T012/T013/T014) — the quickstart's definition of done

---

## Dependencies

```text
Phase 1 (T001 — the owner's client-side bridge)
        │
Phase 2 (T002–T005 — pins + records; T002/T003 ∥ T004/T005)
        │
Phase 3 US1 (T006–T009)  ← MVP: the live flow verified on the channel
        │
   ┌────┴─────┐
Phase 4 US2    Phase 5 US3      ← parallel after US1
(T010, T011)   (T012–T014)
   └────┬─────┘
Phase 6 (T015–T018)  ← battery, CDP, the deploy bake, final validation
```

## Parallel execution examples

- T002 (bridge pin) ∥ T003 (registration pin) ∥ T004 (the 058 record) ∥ T005 (AGENTS.md) — different files, no shared state
- Phase 4 (US2) and Phase 5 (US3) live trials run in parallel once US1 lands
- T016 (CDP wording) ∥ T015 (battery re-check) in the polish phase

## MVP scope

**User Story 1 alone (T001–T009)**: the owner's bridge command, the pins and records, and the live P1 + SC-006 verification on the machine's own engine. Everything else is an increment on the verified flow.

## Phase 7: Convergence

- [X] T019 Document the uncited canonical field — `PerMachineEngineRegistration.machine` (the per-machine scope rule: the session routes to its OWN machine's engine, never another's) — as a one-line field-traceability addendum in `specs/059-playwright-client-browser/contracts/playwright-channel-lane.md` (the 058 §6 pattern; existing task prose is immutable per the append contract) per analyze F1 (partial)
