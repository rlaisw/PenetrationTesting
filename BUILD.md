# BUILD.md

AI-driven penetration-testing control plane pilot. Browser-only UI, Entra-authenticated
Gateway, deterministic Orchestrator, file-based per-workspace storage, hash-chained
audit.

## Layout

- `apps/browser` — React UI on `:3000`
- `apps/gateway` — auth, scopes, reports proxy on `:3002`
- `apps/orchestrator` — phase gates and assessment routing on `:3001`
- `packages/contracts` — frozen JSON Schemas + generated types, hashing, problems
- `packages/store` — workspace layout, atomic IO, audit chain, report builder
- `packages/guardrails` — scope/approval/phase/limit decisions
- `packages/services` — Strix, Cybermes, ARTEX adapters + fakes
- `packages/egress` — nftables rule generation
- `tests/` — unit, contract, integration, E2E, perf

## Prerequisites

Node 22, npm 10, Docker (assessment adapters), an Entra app registration for real
login. Dify app **Penetration Testing** (`e46067e2-a05a-434d-a499-9142cf360790`,
advanced-chat) for the assistant.

## Setup

```bash
npm ci
npm run build:contracts
cp config/.env.example config/.env    # fill secrets
npm run dev                           # browser, gateway, orchestrator
```

Data lives under `DATA_ROOT` (default `./data`). The bootstrap script creates
`_system/` and the workspace skeleton: `scripts/dev/bootstrap-data.sh`.

## Validation

```bash
npm run lint
npm run typecheck
npm run test            # unit + contract + integration + perf
npm run test:e2e        # Playwright (requires the apps running)
npm run verify:audit -- data/<slug>/audit/audit.jsonl
```

## Ports

| Service | Port |
|---|---|
| Browser | 3000 |
| Orchestrator | 3001 (reserved by the plan) |
| Gateway | 3002 |
| Dify | 80/443 (existing nginx) |
| FreeLLMAPI | 3101 (unrelated tool) |

## Adapters

Set `STRIX_URL` and `ARTEX_URL` for live adapters; tests inject fakes. Roles
(feature 003): ARTEX verification is mandatory for reports, Cybermes SOP is
advisory, and live mode also requires `STRIX_COMMAND`/`STRIX_URL`. Reports carry
`excluded_unverified` and `guidance.available`; only ARTEX-verified findings are listed. Assessment
containers should be launched with only their write lane mounted; see
`contracts/package-interface.md`. Egress rules come from `buildEgressPlan` and are
applied per run when `EGRESS_MODE=nft` (needs root and IP/CIDR targets; wildcard
targets are rejected at submission). For per-service write lanes run
`sudo DRY_RUN=0 scripts/dev/lane-perms.sh` once the workspaces exist.

Retest reports are stored as `reports/retest-<UTC>-<seq>/` and resolved by their
manifest `report_id`. Each finding carries a retest status, rendered in the report.

## Known limitations

- Single host, pilot-grade blast radius; production path is per-user containers/hosts.
- Entra tenant/app values are deployment secrets.
- Config-based revocation requires a gateway restart (per the resolved decision).
- Audit retention is a minimum: active workspace files keep their chain and are
  archived/purged once the workspace has a month without writes (splitting a live
  file would break hash continuity).
- Playwright E2E requires the three apps and browser binaries; CI runs unit through
  integration only.
- Retest currently issues and verifies the fresh approval and acknowledges the run;
  the full recon → scan → verify rerun and per-finding status update are follow-up
  work.

## Status vs task plan

All 95 tasks in `specs/001-ai-pentest-control-plane/tasks.md` are complete:
unit/contract/integration/perf tests (70) and Playwright E2E (19) pass, lint and
typecheck are clean, and the quickstart flow was executed end-to-end with a
verified audit chain. Pilot limitations above still apply.

## Live assessment packages (feature 002)

Install the pinned real packages with `scripts/install/install-{cybermes,strix,artex}.sh`,
then `npm run install:readiness`. Live mode (`LIVE_PACKAGES=1`) refuses to start
unless `install/readiness.json` is `ready` and package preflight passes. See
`docs/install/` for identity, Dify, licenses, and rollback.

- Cybermes: Go MCP stdio child, offline knowledge tools.
- Strix: headless CLI (`strix -n`) with its own Docker sandbox.
- ARTEX: pinned GHCR compose, loopback `:8787/:8788`, turbo OFF.

## Exploitation mode (Strix)

The default Strix policy now uses `--scan-mode deep` and no non-destructive
instruction, so Strix may perform exploit validation. This is only for targets
with explicit written authorization; scope, approvals, egress, and audit still
apply. Set `STRIX_SCAN_MODE=quick|standard|deep`, `STRIX_MAX_TURNS`, or a new
`STRIX_INSTRUCTION` to narrow it. Never enable this against production or
third-party assets without authorization.
