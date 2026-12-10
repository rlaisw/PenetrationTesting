# Contract: Playwright-Channel Browser Lane (spec 059)

**Date**: 2026-12-09 | Phase 1 output. Additive over the 058 contracts; every 058 contract that carries over is referenced, not duplicated. Constitution I: nothing existing breaks.

## 1. What is unchanged (the 058 contracts, verbatim)

- The `hermes_browser_task` tool schema — contracts/browser-task-lane.md §1 (spec 058): same signature, same identity params, same `client_origin`.
- The honest-envelope taxonomy and the boundary law — §2 (spec 058): every code, the no-raw-exception boundary, and the `browser-lane-internal-failure` catch carry over unchanged.
- The audit row — §3 (spec 058): `operation=browser-task`, one row per turn, every decision.
- The BROWSER verdict grammar (`SUCCESS` / `PARTIAL: …` / `FAILED: …`) and the 270 s PACE budget (B1).
- The eleven-tool MCP set (no tool added, none changed).

## 2. What changes — the execution channel (inside the tool, no external contract change)

The agent instructions (the lane's targeted instructions) now define the channel:

- **Tool source**: the machine's own Playwright engine, registered per machine as `PlaywrightMCP-<machine>` (gateway `mcp_servers`), reached via the machine's bridge `:18300` with the canonical `Host: 127.0.0.1:3002`.
- **Tool map**: open → implicit (first navigate launches the visible instance); navigate → the engine's navigate; type → the engine's type into the page's real input, then **press Enter** to submit a search; click/scroll/new_tab → the engine's respective tools; download → click the user-named link + relay the browser's own download state, never auto-open; read_back → the engine's page snapshot.
- **Isolation guarantee**: the engine's instances are isolated — the user's existing browser session (including the chat's window) is never driven (SC-003, structural).
- **Consent**: the chat prompt is the consent (spec 059 FR-002); the 058 gate refusals (secrets, shell, out-of-surface) still run before anything.
- **Honest fallback**: no engine available → refuse naming the capability and the install path; NEVER substitute desktop keystrokes (FR-005).
- **Untrusted-content law**: unchanged — page content informs answers, never actions; injections refused and reported (SC-004).

## 3. New infrastructure contracts

### 3a. Bridge forward (client bridge, spec 053 pattern)

```
FORWARDS = (18800 → 127.0.0.1:8800,   # windows-mcp — unchanged
           18888 → 127.0.0.1:8888,   # officemcp  — unchanged
           18300 → 127.0.0.1:3002)   # playwright engine — new, no-ops where absent
```

**Contract test**: the three-port list is pinned so a future bridge edit cannot silently drop the Playwright port.

### 3b. Installer firewall component (client install)

The host-scoped rules cover `18800/18888/18300` (RemoteAddress = the service host only). The rule is added unconditionally; the forward no-ops where the engine is absent (FR-008).

### 3c. Per-machine gateway registration

```yaml
PlaywrightMCP-<machine>:
  url: http://<hostname>:18300/sse
  headers:
    Host: 127.0.0.1:3002
  enabled: true
  connect_timeout: 5
```

Registered per machine with the engine (config.yaml + every profile config); machines without the engine have no entry. **Contract test**: the entry shape (URL form, canonical Host, timeout, enabled) is pinned wherever registrations are defined.

## 4. Back-compatibility statement

- No consumer-facing contract changes: the Dify chatflow routing clause, the tool schema, the envelope taxonomy, and the audit schema are all unchanged from 058 (the channel change is internal to the lane's instructions).
- The superseded 058 keystroke instructions were replaced in place (Constitution V) — the launch lane's non-browser desktop followups are untouched and still served by their own instructions.
- Fleet machines without the engine: every other lane unaffected; browser-control prompts produce the honest refusal (FR-005).

## 5. Field traceability — `PerMachineEngineRegistration.machine`

The one canonical field not cited in implementing-task prose (the append
contract freezes task text): **`PerMachineEngineRegistration.machine`** —
the per-machine scope rule (data-model.md): *the session routes to its OWN
machine's engine, never another machine's*. Enforced structurally by the
registration naming (`PlaywrightMCP-<machine>` resolves only that machine's
bridge) and verified functionally by the FR-005 condition matrix (T014:
a machine without the engine produces the named honest refusal — a session
can never reach a different machine's engine).
