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
| `npx playwright test` | 19 E2E tests passed (1 worker; audit-outage test heals stale perms) |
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
