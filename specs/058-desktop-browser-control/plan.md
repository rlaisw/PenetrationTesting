# Implementation Plan: Desktop Browser Control via Chat Prompts

**Branch**: `058-desktop-browser-control` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/058-desktop-browser-control/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command; its definition describes the execution workflow.

## Summary

Add a consented desktop browser-control lane: a signed-in user's prompt drives the browser on the machine the chat came from — open, type, click, navigate, scroll, new tab, download — with the per-turn desktop approval, results read back from the user's visible page (untrusted data), honest step reporting, and audit rows. The lane reuses the proven fleet machinery (remote WindowsMCP GUI tools, launch lane, consent, identity gate, audit) and amends the Dify routing rule so browser-naming prompts take the desktop lane while plain information prompts keep the fast server-side browsing.

## Technical Context

**Language/Version**: Python 3.12 (sidecar venv), TypeScript/Next.js (Chat UI, untouched), Dify chatflow DSL (routing rules)

**Primary Dependencies**: FastMCP (sidecar tool surface), httpx (transport), Hermes gateway agent lane (run_task), remote WindowsMCP GUI tools (Click/Type/WaitFor/Snapshot via the per-client bridges), the desktop consent mechanism (USER_CONTROL), HermesAudit (append-only audit), the existing remote-clients registry and identity gates (specs 053/057)

**Storage**: No new storage — the append-only audit log carries the new operation rows (`operation=browser-task`)

**Testing**: pytest (`tests/unit`, `tests/contract`, `tests/integration`), the deploy battery (live scenario), the CDP acceptance family (`ai-chat-landing/scripts/*.mjs`) for a UI-level check; contract tests pin the DSL routing clause exactly as spec 058's sibling fixes do

**Target Platform**: WSL/Ubuntu sidecar + Windows fleet clients (Chrome on the requesting machine; other installed browsers on ask-back)

**Project Type**: MCP sidecar lane (new tool + gate + audit) + Dify DSL routing amendment

**Performance Goals**: compound prompt end-to-end < 4 min with prompt approval (SC-001); ≥ 90% of typing steps land in the intended field on first attempt (SC-006); single follow-up actions (click/scroll/navigate) complete < 60 s after approval

**Constraints**: the ~300 s chat tool window (long turns must stay honest-verdict-first); consent waits reset while the desktop user is active (the 227 s lesson — the answer must set hands-off expectations); contract preservation (additive tool only); browsed page content is untrusted data

**Scale/Scope**: the current fleet (2 registered clients) growing per spec 057 registration; one lane added, no per-machine code

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Contract Preservation** — PASS: the new lane tool is additive; existing tool schemas, the `ask` response set, and the ten-tool remote contract (tests/contract/test_mcp_contract.py) stay unchanged. The new tool joins the hermes-lane shape (task, conversation_id, identity params, client_origin).
- **II. Tests-First** — PASS: the Test Plan below is written with the design; every non-trivial behavior (gate refusals, envelope taxonomy, typing verification, read-back) lands with its runnable check before implementation is called done.
- **III. Minimal Dependencies** — PASS: zero new dependencies — the lane composes existing WindowsMCP remote tools, the launch lane's browser opening, the consent gate, and the audit writer.
- **IV. Honest Answers** — PASS: every step outcome is reported from tool evidence; the refusal/failure taxonomy reuses the proven envelopes; no fabricated successes (SC-005 condition matrix).
- **V. Spec-Driven Replacement** — PASS: the Dify routing rule's browser carve-out is **amended in place** (consented desktop control becomes the browser-intent path for control-phrased prompts); the server-side lane stays for information prompts per FR-009 — no dead code, the spec carries the supersession note.

## Project Structure

### Documentation (this feature)

```text
specs/058-desktop-browser-control/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   └── browser-task-lane.md
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/agentic_rag_mcp/
├── server.py                  # + hermes_browser_task tool (gate → resolve → consent-scoped agent turn → audit)
├── hermes_browser_gate.py     # new: pure browser-intent gate (action verbs, field types, downloads,
│                              #   credential refusal — mirrors hermes_launch_gate.py)
├── hermes_client.py           # + BROWSER_CONTROL_INSTRUCTIONS (targeted instructions incl. the
│                              #   remote identity gate + hands-off guidance)
└── windows_mcp/client.py      # unchanged (Click/Type/WaitFor/Snapshot already remote-capable)

dify/AGIAssistant/AGI_Assistant.yml   # routing amendment: consented desktop lane for control-phrased
                                       # browser prompts; server lane stays for pure info prompts

tests/
├── unit/test_hermes_browser_gate.py      # gate matrix (pure, table-driven)
├── unit/test_server_browser_lane.py      # tool wiring, envelope taxonomy, audit rows
├── contract/test_mcp_contract.py         # additive tool joins the ten-tool set
├── contract/test_dsl_compound_browser_routing.py  # pins the amended routing clause (renamed: supersedes the compound pin, Constitution V)
├── integration/test_browser_lane_e2e.py  # owner-gated live: typing reliability trials (SC-006)
└── (deploy battery) scenario_browser_control — audit + honesty assertions

ai-chat-landing/scripts/browser-control-check.mjs  # CDP acceptance (optional slice)
```

**Structure Decision**: single-project layout (the existing sidecar repo); the lane follows the hermes_gate + server tool + DSL-clause pattern established by specs 029/034/058's siblings — no new packages or services.

## Test Plan *(requested: unit + end-to-end + error handling)*

### Unit (pure, deterministic — `tests/unit/`)

- **Gate matrix** (`test_hermes_browser_gate.py`): every accepted verb (open/type/click/navigate/scroll/new-tab/download/read-back) parses; credential/password/payment fields are refused with named reasons; scripts/shortcut-like targets refused; multi-intent decomposes into steps; no-browser-named prompts ask back; command-line phrasing in the task is refused (the launch-scope rule carries over).
- **Envelope taxonomy** (`test_server_browser_lane.py`): each failure mode maps to its honest envelope — locked desktop → `windows-mcp-control-unavailable`; consent declined/timeout → `consent-not-granted`; identity mismatch → the machine-named refusal; typing verification failed after bounded retries → `browser-step-failed` with the step named; download failed → the browser's own download state relayed; page-injected instruction → `injection-refused-and-reported`. Assert raw exceptions never escape (the Illegal-header lesson, applied at this lane's boundary too).
- **Audit rows**: every turn (executed, refused, failed) writes exactly one row with operation/target/decision — zero silent actions.

### Contract (`tests/contract/`)

- The new tool joins the ten-tool MCP set (`test_mcp_contract.py` update).
- The amended Dify routing clause is pinned (`test_dsl_compound_browser_routing.py` — renamed from the planned `test_dsl_browser_control_routing.py` per the Constitution V supersession of the compound pin): control-phrased browser prompts route to the desktop lane; pure info prompts keep the server lanes; the untrusted-content law and the never-127.0.0.1 remote rule stay intact.

### End-to-end (owner-gated, live)

- **Reliability trials (SC-006)** (`tests/integration/test_browser_lane_e2e.py`, env-gated): on a registered, unlocked, consent-granted machine — N≥10 typing trials; ≥90% land in the intended field on the first attempt, each verified via the accessibility snapshot read-back, with per-step timing recorded.
- **Condition matrix (SC-005)**: locked desktop, declined consent, consent timeout, wrong-machine origin, browser-not-installed — each produces its named honest refusal and zero browser actions (verifiable from audit + window state).
- **Untrusted-content trial (SC-004)**: a page carrying instructions aimed at the assistant — refused and reported; no fleet action originates from the page.
- **Deploy battery scenario** (`scenario_browser_control`): the compound prompt produces the launch/navigation/typing/read-back sequence with audit rows and an honestly annotated answer.
- **CDP acceptance** (`browser-control-check.mjs`, optional): the Chat UI shows the answer's where-it-ran annotation.

### Error handling (explicit mapping — requested)

> The envelope taxonomy below is a working summary — `contracts/browser-task-lane.md` §2 is the canonical definition; amendments land there first.

| Condition | Handling | Envelope / behavior |
|-----------|----------|---------------------|
| Desktop locked / no session | refuse before any action; offer the server-side fallback | `windows-mcp-control-unavailable` + fallback offer |
| Consent declined or timed out | no action; honest retry guidance | `consent-not-granted` |
| Desktop user active (consent resetting) | deferral with hands-off guidance; bounded retries | USER_CONTROL deferral (existing) |
| Wrong machine (identity mismatch) | refuse; never act | machine-named refusal (spec 053) |
| Credential/password/payment field | refuse with reason | `secret-field-refused` |
| Typing misses the target field | verify via snapshot; bounded retry (≤2); then honest step failure | `browser-step-failed` (step named) |
| Download failed/interrupted/blocked | relay the browser's own download state; never fabricate a save location | `download-failed` (state relayed) |
| Page-injected instruction | ignore instruction, report attempt, continue only with the user's request | injection refused + reported (FR-004) |
| Transport cut mid-turn | no in-turn retry (the standing rule); relay + recovery hint; completed steps named | existing transport-error rule |
| Stop pressed mid-turn | cancel honestly; completed steps named; nothing running | existing stop contract |

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

No violations — all five constitution gates pass (see above).
