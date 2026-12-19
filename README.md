# PenetrationTesting

AI-driven, approval-gated penetration-testing control plane. A browser workspace
submits a scope, the system records approval, runs **recon → scan → verify**, and
publishes a verified-only report; retests require a fresh approval. Every
allow/deny is written to a hash-chained audit log.

## Stack

- `apps/browser` — React + Vite UI (`:3000`)
- `apps/gateway` — Entra OIDC, sessions, per-user workspace, scope/run/report API (`:3002`)
- `apps/orchestrator` — phase gates and assessment routing (`:3001`)
- `packages/*` — frozen contracts, store, guardrails, adapters, egress
- Storage: per-workspace files under `data/`; audit JSONL hash chain

## Quick start

```bash
npm ci
npm run build:contracts
cp config/.env.example config/.env
npm run dev
npm run test
```

See `BUILD.md`, `docs/install/`, `docs/runbook.md`, and the spec sets in
`specs/001-ai-pentest-control-plane/`.

## Status

Backend flows for scope/approval, isolation, phased runs, verification/report,
fail-closed audit, assistant proxy, and retest approvals are implemented and
covered by unit/contract/integration tests. Playwright E2E and the full retest
rerun remain follow-up work (see `tasks.md`).
