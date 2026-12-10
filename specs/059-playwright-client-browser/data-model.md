# Data Model: Client Playwright Browser Control (spec 059)

**Date**: 2026-12-09 | Phase 1 output. Spec 058's entities carry over verbatim (BrowserControlTurn, BrowserStep, ReadBackPayload, DownloadReport) — this channel changes the execution engine and adds one new entity. Field types are logical, not implementation types.

## New entity

### PerMachineEngineRegistration

The gateway's registration of a fleet machine's own Playwright engine — the route the agent's browser tools resolve through.

| Field | Description | Rules |
|-------|-------------|-------|
| `machine` | the fleet machine the engine runs on | from the per-machine registration name (`PlaywrightMCP-<machine>`); the session routes to its OWN machine's engine — never another machine's (spec edge case) |
| `bridge_url` | `http://<hostname>:18300/sse` | the machine's bridge forward → the loopback-only engine; hostname form (spec 053 amendment), never raw IP |
| `canonical_host` | `127.0.0.1:3002` | the canonical-Host discipline carried through the bridge untouched (spec 053) |
| `connect_timeout` | 5 s | an absent/dead engine must never delay a gateway boot (the 12-08 lesson) |
| `enabled` | true | per-machine; machines without the engine have no entry (not a disabled entry) |

**Lifecycle**: registered when the machine's engine is installed/registered (the installer + the registration flow); unregistered/absent → the lane's honest refusal (FR-005), never a silent fallback.

**Validation**: a registration without a live engine behind it fails fast (5 s) and the lane refuses honestly; the registration MUST be scoped so the session's machine matches the engine's machine.

## Carried-over entities (spec 058, channel-agnostic — unchanged)

- **BrowserControlTurn**: same fields (`turn_id`, `target_machine`, `approval_state`, `steps`, `outcome`, `audit_row`) — `approval_state` semantics change per spec 059 FR-002: the chat prompt IS the consent (the value is granted at prompt acceptance; there is no desktop-approval state machine on this channel).
- **BrowserStep**: same fields; `verification` is now the engine's own tool result (deterministic page state) rather than before/after accessibility snapshots.
- **ReadBackPayload**: same fields (`source_machine`, `visible_text`, one-way untrusted flow) — `visible_text` comes from the engine's page snapshot.
- **DownloadReport**: same fields — the browser's own download state, verbatim, never auto-opened.

## Relationships

`PerMachineEngineRegistration` 1—1 with the fleet machine (per `remote-clients.toml` entry); a `BrowserControlTurn` executes through exactly one registration (its own machine's). All 058 relationships otherwise hold.

## Validation summary (from the spec)

- The user's existing browser session is structurally never driven (SC-003): the engine launches isolated instances only.
- No keystroke substitution on engine absence (FR-005): the refusal names the missing capability and the install path.
- Every turn leaves exactly one audit row (FR-007 / SC-002) — the 058 contract.
- ≥90% first-attempt typed-step landing across the live trials (SC-006).
