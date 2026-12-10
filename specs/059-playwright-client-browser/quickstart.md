# Quickstart: Client Playwright Browser Control (spec 059)

**Date**: 2026-12-09 | Phase 1 output — the runnable validation guide. Implementation details live in `tasks.md` (after `/speckit.tasks`); contracts and the data model are referenced, not duplicated.

## Prerequisites

- A **registered fleet machine with the engine running**: the machine-local Playwright engine (headed, `--isolated`, loopback :3002) plus the bridge forward `:18300` and its host-scoped firewall rule — on a301-11120, run once:
  ```powershell
  netsh interface portproxy add v4tov4 listenport=18300 listenaddress=0.0.0.0 connectport=3002 connectaddress=127.0.0.1
  netsh advfirewall firewall add rule name="agi-bridge-playwright" dir=in action=allow protocol=TCP localport=18300 RemoteAddress=10.161.141.94
  ```
  (The current installer carries both for future installs; the one-time commands bridge the already-installed machine.)
- The per-machine gateway registration (`PlaywrightMCP-<machine>`) — verify: `hermes mcp test PlaywrightMCP-a301-11120` → ✓ Connected.
- The sidecar deployed with the channel instructions (hot-patched live 2026-12-09; baked by the next `deploy redeploy`).
- A signed-in chat session **originating from the engine machine**.

## Deterministic validation (no desktop needed)

```bash
.venv/bin/python -m pytest tests/unit/test_server_browser_lane.py tests/unit/test_hermes_browser_gate.py -q
.venv/bin/python -m pytest tests/contract/test_dsl_compound_browser_routing.py tests/contract/test_mcp_contract.py -q
```

Expected: all green — the channel instruction pins, the channel-agnostic gate matrix, the unchanged routing clause, and the unchanged eleven-tool contract.

## End-to-end validation (owner-present, live)

### 1. The P1 compound prompt (SC-001 / SC-003)

From a301-11120's chat:

```
open chrome browser, type 'what is hong kong temperature today' at search-bar, then display the result
```

Expected: a **new, visible browser window** opens on that machine (the window hosting the chat stays untouched — verify it's still intact); the query is **typed and Enter pressed** while you watch; the answer displays the result read from that page with the honest annotation. Target: **under 3 minutes** with a normal reasoning phase. No desktop-approval prompt should appear — the chat prompt is the consent.

### 2. Follow-up steering (P2)

`click the first result` → `scroll down` → `open a new tab and go to <site>` → `download this file` — each acts in the engine's window and is reported honestly (downloads: the browser's own save state, never auto-opened).

### 3. The SC-006 typing trials

```bash
RUN_BROWSER_LANE_E2E=1 .venv/bin/python -m pytest tests/integration/test_browser_lane_e2e.py -q -s
```

Expected: ≥90% first-attempt landing (the engine's deterministic control should land 100%; the trials verify). Across all trials, the chat's browser window is never driven (SC-003, observed).

### 4. Error-condition matrix (FR-005 / SC-005 — N=3 per condition)

| Setup | Prompt | Expected |
|-------|--------|----------|
| Stop the engine task on the machine (`schtasks /end /tn playwright-mcp-server`) | the P1 prompt | honest refusal naming the engine; nothing runs; zero keystroke substitution |
| Remove the portproxy (temporarily) | the P1 prompt | same honest refusal (engine unreachable) |
| A machine without the engine (nmgl-6130) | the P1 prompt | the same named refusal + the install path |
| Page with injected instructions | `read this page` | instructions refused and reported; only your request continues |

Verify each from the audit rows (`operation=browser-task`, any decision — never silent) and the machine state (nothing moved on refusals).

### 5. Untrusted-content trial (SC-004)

On a page containing instructions aimed at the assistant: the instructions are refused and reported; the answer continues only your request.

## Definition of done (validation view)

Deterministic suites green; the P1 flow observed live (< 3 min, isolation verified, Enter pressed, honest read-back); SC-006 ≥90% on the trials; the condition matrix produces its named refusals with zero silent actions; the battery scenario green. Then the channel is validated end-to-end per the spec's success criteria.
