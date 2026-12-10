---
description: "Task list for spec 058: Desktop Browser Control via Chat Prompts"
---

# Tasks: Desktop Browser Control via Chat Prompts

**Input**: Design documents from `/specs/058-desktop-browser-control/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: Included — the feature specification's plan explicitly requests unit + end-to-end test tasks (tests-first, Constitution II).

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story mapping (US1, US2, US3)

## Implementation Strategy

MVP first: **User Story 1 alone is the deliverable slice** — the compound prompt (open Chrome → type in the visible search bar → read the result from the user's page → honest annotation) proves the whole lane end-to-end. US2 (steering + downloads) and US3 (page read-back) build on US1's foundation and can proceed in parallel after it. Every phase keeps the full suite green (Constitution II) and nothing ships without its honest-envelope behavior (Constitution IV).

---

## Phase 1: Setup

- [X] T001 Create the pure browser-intent gate module `src/agentic_rag_mcp/hermes_browser_gate.py` following the `hermes_launch_gate.py` pattern (dataclass verdict, pure functions, no I/O) with the v1 verb set skeleton: open, type, click, navigate, scroll, new_tab, download, read_back
- [X] T002 Add `BROWSER_CONTROL_INSTRUCTIONS` constants to `src/agentic_rag_mcp/hermes_client.py`: targeted agent instructions carrying the machine-identity gate (COMPUTERNAME match before any action, never 127.0.0.1 for remote turns), the hands-off consent guidance, verify-act-verify for every step, and the untrusted-content law for page text

## Phase 2: Foundational (blocking prerequisites for all stories)

- [X] T003 [P] Implement the honest-envelope taxonomy for the lane in `src/agentic_rag_mcp/server.py` helpers (or a small `browser_lane.py` module if cleaner): every failure mode maps to its named code from `contracts/browser-task-lane.md` §2 — `windows-mcp-control-unavailable` (+ server-lane fallback offer), `consent-not-granted`, `user-control-deferral`, `wrong-machine:<name>`, `secret-field-refused`, `browser-step-failed`, `download-failed`, `injection-refused-and-reported` — and no raw exception ever escapes the tool boundary
- [X] T004 [P] Write unit tests for the envelope taxonomy in `tests/unit/test_server_browser_lane.py`: one test per envelope code, asserting raw exceptions are classified (the Illegal-header lesson applied at this boundary), before the lane's execution logic exists (tests-first)
- [X] T005 Wire the `hermes_browser_task` tool registration into `src/agentic_rag_mcp/server.py` with the exact signature from `contracts/browser-task-lane.md` §1 (task, conversation_id, hermes_slug/oid/email, client_origin), the audit row (`operation=browser-task`, one per turn per data-model `BrowserControlTurn.audit_row`), and the identity/origin resolution reused from the sibling lanes
- [X] T006 Update the tool-set contract in `tests/contract/test_mcp_contract.py` to include the additive `hermes_browser_task` (ten-tool set becomes eleven; nothing else changes)

## Phase 3: User Story 1 — Search visibly in my own browser (P1, MVP)

**Goal**: the compound prompt works end-to-end on the requesting machine: browser opens, query typed in the visible search bar, result read back from the user's page, honestly annotated.
**Independent test**: quickstart.md §E2E-1 (SC-001) — the live compound prompt from a fleet client, plus the deterministic suites.

- [X] T007 [US1] Implement the P1 gate path in `src/agentic_rag_mcp/hermes_browser_gate.py`: parse the compound prompt into ordered steps (open the named browser → type the quoted query into the search bar → read back the visible result); refuse command-line/script phrasing and unknown browsers with an ask-back; enforce `BrowserStep.value` never-secrets and `BrowserStep.target` user-named-only per data-model.md (`BrowserStep.value`, `BrowserStep.target`)
- [X] T008 [US1] Write the gate unit tests in `tests/unit/test_hermes_browser_gate.py`: the full acceptance matrix from plan.md's Test Plan — verb parsing, decomposition into steps, ask-backs, refusals (tests-first; run before T007 is called done)
- [X] T009 [US1] Implement the lane's consent-scoped execution in `src/agentic_rag_mcp/server.py`: per-turn desktop approval gating every step per data-model.md (`ConsentGrant.state`, `ConsentGrant.scope` — no step executes unless `granted`; scope is the whole turn, not per-step), browser opening delegated to the existing launch-lane flow, the typed step executed via the remote WindowsMCP Click/Type with focus-confirmed → act → after-state-confirmed verification (`BrowserStep.verification`, bounded retry ≤2, then `browser-step-failed` with the step named)
- [X] T010 [US1] Implement the visible-page read-back for the result in the lane flow: read the accessibility-snapshot text of the user's browser window as the answer source per data-model.md (`ReadBackPayload.visible_text` — untrusted data, one-way flow into answers) and annotate the answer with where each part ran (FR-009's desktop-as-workspace rule from the clarification)
- [X] T011 [P] [US1] Amend the Dify routing clause in `dify/AGIAssistant/AGI_Assistant.yml`: control-phrased browser prompts (naming the user's browser + visible-action phrasing) route to `hermes_browser_task`; pure information prompts keep the server-side lanes; the unavailable-desktop refusal offers the server-side fallback — replacing (not duplicating) the current compound-amendment sentence, per Constitution V
- [X] T012 [P] [US1] Write the routing contract test `tests/contract/test_dsl_browser_control_routing.py`: pin the control-clause, the pure-info default, the fallback offer, and the intact security lines (untrusted-content law, never-127.0.0.1, identity gate) per `contracts/browser-task-lane.md` §4
- [X] T013 [US1] Write the live E2E reliability harness `tests/integration/test_browser_lane_e2e.py` (owner-gated, env `RUN_BROWSER_LANE_E2E=1`): N≥10 typing trials on a consented registered machine, each verified via the snapshot read-back, ≥90% first-attempt landing (SC-006), per-step timings recorded

## Phase 4: User Story 2 — Follow-up interactions + downloads (P2)

**Goal**: steering the same visible browser by prompt (click/scroll/navigate/new-tab) and downloading a user-named file with an honest save-location report.
**Independent test**: quickstart.md §E2E-2/3 — the steering sequence and the download scenario.

- [X] T014 [US2] Extend the gate `src/agentic_rag_mcp/hermes_browser_gate.py` with the follow-up verbs (click a named link/button, scroll, back/forward navigate, new tab to a URL) and the download intent, all user-named-only targets
- [X] T015 [US2] Implement follow-up execution in the lane (`src/agentic_rag_mcp/server.py`): each verb through the consented WindowsMCP path with the same verify-act-verify discipline and honest step reporting (`BrowserStep.outcome` verbatim)
- [X] T016 [US2] Implement the download flow per data-model.md (`DownloadReport.browser_state`, `DownloadReport.saved_location`): trigger via Click on the user-named link, read the browser's own download state from the snapshot, relay it verbatim, never open/launch the downloaded file (FR-011), and report failed/interrupted/blocked downloads honestly
- [X] T017 [US2] Write the unit tests for the new verbs and the download refusal/honesty matrix in `tests/unit/test_hermes_browser_gate.py` (extend) — including the never-auto-open boundary and the no-fabricated-path rule

## Phase 5: User Story 3 — Ask about what my browser shows (P3)

**Goal**: read-back questions answered from the user's visible page, with page-injected instructions refused and reported.
**Independent test**: quickstart.md §E2E-4 (SC-004) — the adversarial page trial.

- [X] T018 [US3] Implement the read_back action end-to-end in the lane (`src/agentic_rag_mcp/server.py`): snapshot the visible page, answer from it as untrusted data per data-model.md (`ReadBackPayload.visible_text`), detect instruction-like content aimed at the assistant, refuse it, and report the attempt in the answer (FR-004) — no fleet action ever originates from the page
- [X] T019 [US3] Implement the server-side fallback offer in the unavailable-desktop refusal path per `contracts/browser-task-lane.md` §2: when the desktop lane refuses (locked/declined), the envelope carries the offer for the server-side browsing lane (FR-009)
- [X] T020 [US3] Write the untrusted-content unit tests in `tests/unit/test_server_browser_lane.py` (extend): injection payloads classified as `injection-refused-and-reported`, read-back flows one-way into answers, and the fallback-offer text present on unavailability envelopes

## Phase 6: Polish & Cross-Cutting

- [X] T021 Add the deploy battery scenario `scenario_browser_control` to `src/agentic_rag_mcp/deploy/battery.py`: the compound prompt produces launch → navigation → typing → read-back with audit rows and an honestly annotated answer, following the `scenario_office_routing` pattern
- [X] T022 [P] Write the optional CDP acceptance script `ai-chat-landing/scripts/browser-control-check.mjs` following the existing script family: assert the answer renders with the where-it-ran annotation
- [X] T023 [P] Update `AGENTS.md` with the new lane's one-paragraph operational description (tool, envelope codes, routing clause, the hands-off expectation) matching the existing lane entries
- [ ] T024 (owner-gated live) Run the error-condition matrix validation from quickstart.md §E2E-4 (SC-005): locked desktop, declined consent, consent timeout, wrong machine, secret field — each produces its named envelope, zero silent actions (audit cross-check), zero fabricated successes
- [ ] T025 (owner-gated live) Full-suite validation before merge: `.venv/bin/python -m pytest tests/unit tests/contract -q` green, the deterministic quickstart commands green, and the live owner-gated checks recorded — matching the quickstart's definition of done

---

## Dependencies

```text
Phase 1 (T001, T002)
        │
Phase 2 (T003–T006)  ← foundational: envelopes, tool wiring, audit, contracts
        │
Phase 3 US1 (T007–T013)  ← MVP: the lane works end-to-end
        │
   ┌────┴─────┐
Phase 4 US2    Phase 5 US3      ← parallel after US1
(T014–T017)    (T018–T020)
   └────┬─────┘
Phase 6 (T021–T025)  ← battery, docs, matrix, final validation
```

## Parallel execution examples

- T003 (envelopes) ∥ T004 (their tests) ∥ T002 (instructions) — different files, no shared state
- T011 (DSL clause) ∥ T012 (its contract test) ∥ the US1 sidecar tasks — the yml edit and its test are independent of the Python lane
- US2 (Phase 4) and US3 (Phase 5) run in parallel once US1 lands
- T022/T023 polish in parallel with T024's owner-gated validation prep

## MVP scope

**User Story 1 alone (T001–T013)**: the exact compound prompt from the spec, working end-to-end on a registered machine with consent, honest annotation, and the measured typing reliability — everything else is an increment on this foundation.

## Phase 7: Convergence

- [X] T026 Add the broad exception→honest-envelope catch around `hermes_browser_task`'s turn-execution path in `src/agentic_rag_mcp/server.py` so unmapped mid-turn exceptions become the generic honest failure with the step named — never raw exception text to the user (contracts/browser-task-lane.md §2) (partial)
- [X] T027 Deploy the lane: run the sidecar redeploy with `HERMES_PROVISION_TOKEN` exported and publish the amended chatflow to both explicit app IDs (194e1edf…, 7863fbe2…), then verify the published workflows carry the spec-058 routing clause per plan.md delivery + quickstart.md prerequisites (missing)
- [X] T028 Add the spec-058 supersession record to the compound amendment section in `specs/037-browser-lanes/spec.md` per Constitution V (partial)
- [X] T029 Update the stale "ten-tool set" mention in AGENTS.md's spec-053 section to reflect the eleven-tool set after `hermes_browser_task` per Constitution I (partial)

## Phase 8: Convergence

- [X] T030 Document the uncited canonical fields — `BrowserControlTurn.target_machine`, `BrowserControlTurn.approval_state`, `ConsentGrant.machine`, `ReadBackPayload.source_machine` — with their constraints in `specs/058-desktop-browser-control/contracts/browser-task-lane.md` §1 so the field traceability lives in the canonical contract (existing task prose is immutable per the append contract) per plan: data-model citation rule (partial)
- [X] T031 Amend `BrowserStep.value` in `specs/058-desktop-browser-control/data-model.md` to read "text to type, URL to navigate, or back/forward for history navigation" so the canonical model matches the implemented and tested gate convention per data-model.md BrowserStep.value (partial)
- [X] T032 Fix the adversarial-trial count N=3 per condition in `tests/integration/test_browser_lane_e2e.py` and the quickstart §E2E-4 condition-matrix table per SC-003/SC-005 (partial)
- [X] T033 Declare contracts §2 the canonical envelope taxonomy (reference it from plan.md's error-handling table intro) and align the lane name to "browser-control lane" across AGENTS.md and contracts per plan.md error-handling decision (partial)

## Phase 9: Post-diagnostic fixes (2026-12-09, owner-directed)

- [X] T034 Cap the browser lane's turn budget at 270 s (90% of the ~300 s streamed chat tool window) in `src/agentic_rag_mcp/server.py` and add the PACE guidance to `BROWSER_CONTROL_INSTRUCTIONS` so the honest PARTIAL/FAILED verdict always lands before the silent stream cut; boundary test added per B1 (diagnostic 2026-12-09) (partial)
- [X] T035 Amend SC-002 with the pre-tool-cut carve-out in `specs/058-desktop-browser-control/spec.md` per W2 (diagnostic 2026-12-09) (partial)
- [X] T036 Correct the stale test filename in `specs/058-desktop-browser-control/plan.md` (the actual pin file is `test_dsl_compound_browser_routing.py` per the Constitution V supersession) per W3 (diagnostic 2026-12-09) (partial)
- [X] T037 Record the owner decision to keep deepseek-v4.1-flash (the B1 cap + split pattern is the latency mitigation) in `specs/058-desktop-browser-control/quickstart.md` per N1/W1 (note)
