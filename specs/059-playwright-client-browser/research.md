# Research: Client Playwright Browser Control (spec 059)

**Date**: 2026-12-09 | Phase 0 output. All findings verified against today's live session on a301-11120 unless noted.

## R-1: Execution channel — the machine's own Playwright engine vs the 058 keystroke lane

- **Decision**: Route browser-control turns to the per-machine Playwright engine (registered as `PlaywrightMCP-<machine>`, reached through the machine's bridge port 18300 → loopback 3002). The 058 keystroke channel is superseded for browsers.
- **Rationale**: The owner's explicit direction (2026-12-09, "Use Playwright MCP to control a301-11120 chrome browser"); the engine's deterministic control eliminates the ~84 s of USER_CONTROL idle-wait cycles and the keystroke-verification cost measured on the keystroke lane (185–296 s turns); the engine is `--isolated` (its own instance — the "new window session" requirement by design) and headed (the user watches it drive). The client diagnostics confirmed: `playwright-mcp.cmd --isolated --port 3002 --host 127.0.0.1`, node listening on 127.0.0.1:3002, no `--headless` flag.
- **Alternatives considered**: (a) keep the WindowsMCP keystroke channel — rejected by the owner; (b) attach Playwright to the user's existing Chrome session — impossible: Playwright always drives its own instance; (c) the server-side Playwright — not on the user's machine, doesn't satisfy "control my desktop browser".

## R-2: Reachability — how the agent reaches a loopback-only engine on another machine

- **Decision**: A third bridge forward (`0.0.0.0:18300 → 127.0.0.1:3002`) in `services/client-bridge/bridge.py` + a host-scoped firewall rule (18300, RemoteAddress = the service host) added to the installer's firewall component; the per-machine gateway registration (`url: http://<hostname>:18300/sse`, canonical `Host: 127.0.0.1:3002`, `connect_timeout: 5`, enabled) in config.yaml + every profile.
- **Rationale**: The exact spec-053 pattern the fleet already runs (18800→8800, 18888→8888); the canonical-Host discipline carries; `connect_timeout: 5` keeps an absent engine from delaying gateway boots (the 12-08 lesson). The forward no-ops where the engine is absent (FR-008).
- **Alternatives considered**: exposing the engine directly on the LAN — rejected (loopback-only is correct); a per-machine port choice — rejected (a fixed forward keeps the installer and registration uniform).

## R-3: Consent posture — chat-prompt-as-consent for the isolated channel

- **Decision**: The user's chat prompt is the consent; the desktop-approval idle waits disappear.
- **Rationale**: The engine drives its own isolated instance — no keystrokes into the user's windows, no take-over of their session; the 058 gate still refuses secrets/shell/out-of-surface before anything runs; the isolation is what makes chat-level consent defensible (the owner accepted this recommendation 2026-12-09). SC-003 pins the structural isolation.
- **Alternatives considered**: keep a WindowsMCP-mediated approval — rejected (it reintroduces the ~28 s idle-wait cycles the channel exists to remove, and the consent would gate a different browser than the one driven).

## R-4: Read-back source — the engine's own page state

- **Decision**: Results are read from the engine's page snapshot (its own browser state), reported honestly including inconsistencies the page displays (the 06:38 turn's honest two-figures report is the pattern).
- **Rationale**: The engine's snapshot is deterministic and IS the page the user is watching — one source of truth (the 058 clarification A carried over); the untrusted-content law applies unchanged (page text informs, never instructs).
- **Alternatives considered**: server-side fetch of the same URL — rejected (the answer could disagree with what the user watched; dissonance the 058 clarification already rejected).

## R-5: Failure modes and the honest fallback

- **Decision**: No keystroke substitution — when the engine is unreachable/unregistered, the lane refuses honestly (the instructions' FALLBACK clause); tool errors retry once then report the step failed; the 058 boundary catch, PACE budget, gate envelopes, and audit contract carry over verbatim.
- **Rationale**: The owner's explicit answer (Clarifications, spec 059); honesty over silent degradation (Constitution IV); the 058 error machinery is channel-agnostic and already tested (boundary test, envelope taxonomy, condition matrix).
- **Alternatives considered**: automatic keystroke fallback to the 058 channel — rejected (the owner's Q&A; the fallback's idle-waits and reliability are what this channel retires).

## R-6: What carries over unchanged from 058

- The `hermes_browser_task` tool schema and the eleven-tool contract; the gate (`hermes_browser_gate`) — parse/refusal behavior is channel-agnostic; the honest-envelope taxonomy; the audit row (operation, target machine, decision); the B1 pacing budget (270 s); the BROWSER verdict grammar; the DSL routing clause (no edit needed — the clause routes to the tool; the tool's instructions define the channel).

## Unresolved items

None — no NEEDS CLARIFICATION remains; the one material question (keystroke fallback) is answered in the spec's Clarifications.
