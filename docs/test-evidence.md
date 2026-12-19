# Test Evidence

Date: 2026-12-14 (local). Environment: WSL2 Ubuntu, Node 22.23.3.

## Commands and results

| Command | Result |
|---|---|
| `npm run build:contracts` | 8 schema types generated |
| `npx tsc -p tsconfig.base.json` | clean |
| `npx eslint .` | clean |
| `npx vitest run` | 29 files, 83 tests passed |
| `npm -w apps/browser run build` | built successfully |
| `npm run verify:audit -- <audit.jsonl>` | OK (smoke file, and 7-entry quickstart chain) |
| `npx playwright test` | 19 core E2E passed; 2 gated install/isolation E2E passed with LIVE_PACKAGES=1 |
| quickstart curl flow | login → scope → recon → scan → verify → build → report list → audit OK |

## Coverage of the acceptance matrix

- Scope/approval: contract + integration tests (auto-approval, edit invalidates).
- Isolation: two-user workspaces, cross-user report denial, revocation audit.
- Phase order: scan-before-recon, stale scope, concurrency, adapter timeout.
- Audit: chain verification, tamper detection, unwritable-sink `503` with no run.
- Reports: verified-only, labeled draft, sealed artifacts, hash check.
- Assistant: stub chat, context-token intake, invalid-token rejection.
- Retest: 1-hour fresh approval, orchestrator acceptance and 428 without it.
- Performance smoke: 500-finding render, 200 audit appends.

Playwright suites (E2E-01..15, isolation, pilot, negative runner) and the quickstart
walkthrough were executed. Remaining limitations are in `BUILD.md` (single host,
pilot-grade boundaries, Entra deployment values).

## Convergence round (Phase 12)

- Gateway retest now forwards to the orchestrator and is covered with a stub.
- Retest reports resolve by manifest id; retest statuses are classified and rendered.
- Session cookies are Secure in Entra mode; read actions are audited; wildcard
  targets are rejected for egress; scope version lineage returns all versions.
- Assistant report-status route added; lane-permission and retention scripts updated;
  CI has an E2E job.
- Audit append latency re-baselined to ~30 ms/entry on WSL ext4 (fsync per entry);
  `packages/store/src/audit.ts` documents the batching shortcut.

## Convergence round (Phase 13)

- Report/run reads are authorized before audit; cross-user report access returns
  403 and is audited as a denial; invalid scope submissions are audited.
- Cybermes is now an MCP client with a gated `/sop` route writing `hints/sop/`;
  `/me`, `/chat`, and `/intake/status` actions are audited.
- Retest emits all three statuses (`still-reproducible`, `fixed`,
  `cannot-confirm`); `/intake/status` exposes approval state/expiry.
- Retention note: active audit files keep their chain and rotate when the
  workspace is inactive (12-month minimum retention).

## Convergence round (Phase 14)

- Production startup refuses `AUTH_MODE=fake`, development secrets, or missing
  Entra settings; orchestrator refuses development secrets in production.
- CI E2E now starts the stack, waits, runs Playwright, and tears down in one step.
- Login/logout allow actions are audited; the browser scope-hash race was fixed.

## Convergence round (Phase 15)

- Audit appends now take a cross-process lock directory and re-read the tail under
  it, so Gateway and Orchestrator cannot fork the chain; a two-process test appends
  80 entries and verifies one contiguous chain.

## Analysis remediation (C1–C4)

- Wildcard scope targets are rejected in v1 (spec, data model, both scope schemas);
  egress applies to concrete hosts/IPs/CIDRs.
- SOP audit entries use `phase: "sop"` (audit schema, data model, route).
- `POST /sop` is documented in the API contract.
- Audit retention is defined as a 12-month minimum; active chains are never split.

## Live package installation (feature 002)

- `@pt/install` manifest/readiness/secrets/preflight/runner implemented with
  contract and integration tests.
- `CliStrix` (headless CLI + `vulnerabilities.json` parser) and `ArtexClient`
  (tokenised task/export) implemented and tested against fakes.
- Cybermes MCP client now discovers `tools/list`, allowlists knowledge tools, and
  rejects exec/network tools; probe added.
- Egress planner accepts the LLM host set; installer/rollback/loopback/acceptance
  scripts and install docs added.
- Live gate refuses startup unless `install/readiness.json` is ready and package
  preflight passes.

- Live-gate startup, fake ARTEX harness, hint-mapping/error taxonomy, rollback
  volume preservation, docs, and gated CI job are implemented and unit-tested.

### Live install status (feature 002)

Cybermes (pin 657b5b2) built, Strix 1.8.1 installed from commit 394a652, ARTEX
running and claimed, readiness `ready`. Blocked: ARTEX LLM key and real task-API
mapping for `ArtexClient`; see `docs/install/validation.md`.

### Role enablement live acceptance (feature 003)

- Command: `LAB_TARGET=172.27.0.11 LIVE_PACKAGES=1 scripts/install/acceptance.sh`
  (live stack: `ARTEX_MAX_HINTS=3`, `RUN_TIMEOUT_MS=3600000`, `DATA_ROOT=/tmp/pt-accept7`).
- Result: completed 2026-12-17; ARTEX task #9 `done`.
- Report: `184e5967-642a-41ea-99b1-1484f7e4504d` (kind `initial`,
  `excluded_unverified: 4`, `guidance.available: false`, verified-only summary).
- Audit: `npm run verify:audit -- /tmp/pt-accept7/u-c58442ec51205fdc/audit/audit.jsonl`
  → `OK` (6 entries, chain valid).
- Root cause fixed during this run: verification goal now names each candidate and
  forbids local artifact paths (ARTEX had stalled retrying host-only
  `vulnerabilities.json`), and scanner hint targets are normalized to their host.
- Caveat: the 3 capped candidates were coverage hints, so zero findings were
  confirmed; the verified-only reporting path is proven, not a positive finding.

### Dual-scanner live acceptance (feature 004)

- Command: `LAB_TARGET=172.27.0.11 LIVE_PACKAGES=1 scripts/install/acceptance.sh` with
  `ARTEX_SCAN_ENABLED=1`, `ARTEX_SCAN_MAX_HINTS=2`, `ARTEX_MAX_HINTS=2`, `DATA_ROOT=/tmp/pt-dual6`.
- Result: completed 2026-12-18; scan `{strix: ran, artex: ran}`, verify completed.
- Report: `739f363b-8191-4976-a356-1a84823432c6` — `excluded_unverified: 4`,
  `scanners: strix {ran, 4 candidates, 0 confirmed}, artex {ran, 0 candidates, 0 confirmed}`.
- Audit: `OK` (9 entries, chain valid).
- Root cause fixed: ARTEX scan task stalled with `in_flight: 0`; the adapter now detects frozen
  tokens and calls task control `resume` (fallback `resume_planning`), which let both scan and
  verify finish. ARTEX returned 0 candidates this run; candidate export remains to improve.

### Dual-scanner live acceptance — verified (feature 004, 2026-12-19)

- Setup: `ARTEX_SCAN_ENABLED=1`, `ARTEX_SCAN_MAX_HINTS=2`, `ARTEX_MAX_HINTS=2`,
  `ARTEX_SCAN_TIMEOUT_MS=900000`, `ARTEX_VERIFY_TIMEOUT_MS=1800000`, `EGRESS_BRIDGE=pt-assess`,
  `DATA_ROOT=/tmp/pt-final`.
- ARTEX settings enabled via `PUT /api/settings`: `traffic_capture: true`,
  `agent_traffic_binding: true` (required for HTTP findings to bind captured traffic and satisfy
  ARTEX's `prove_goal` gate; without it verify goals stay open and the task never finishes).
- Orchesrator attached each task's egress proxy to `pt-assess` (`artex_egress_attach task=29/30`).
- Scan: `{strix: ran, artex: ran}` — 5 Strix candidates, 2 ARTEX candidates.
- Verify: ARTEX task 30 `done`, goals 2/2 `met`, 5 confirmed findings.
- Report: `b22e0f33-d6f5-45c6-a155-9ff116a809e6` — 5 verified findings (`still-reproducible`),
  `excluded_unverified: 3`, `guidance.available: false`,
  `scanners: strix {ran, 3 candidates, 0 confirmed}, artex {ran, 2 candidates, 2 confirmed}`;
  audit chain `OK` (9 entries).
