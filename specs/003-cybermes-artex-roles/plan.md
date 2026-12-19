# Implementation Plan: Enable Cybermes and ARTEX Roles

**Branch**: `003-cybermes-artex-roles` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-cybermes-artex-roles/spec.md`

## Summary

Enable the two approved assessment roles that the governance design assigns but the
pilot currently does not use: Cybermes as an MCP-only knowledge/SOP provider and
ARTEX as the sole verifier of scan findings. Enablement is configuration-driven
(readiness gate + server-side adapters), enforcement stays in the Orchestrator's
guardrails, and reporting includes only ARTEX-verified findings with an excluded
count for anything that could not be reproduced. The Penetration Testing assistant
remains a UX layer and is not modified.

## Technical Context

**Language/Version**: TypeScript 5.7 on Node 22 (existing monorepo; no new runtime)

**Primary Dependencies**: Express 4 (gateway/orchestrator), AJV (contracts), pino (logging), Vitest, Playwright; external packages: Strix CLI, Cybermes MCP binary, ARTEX REST API

**Storage**: file-based per-workspace JSON under `DATA_ROOT` (packages/store, hash-chained audit); ARTEX keeps its own PostgreSQL (external, loopback only)

**Testing**: Vitest (unit, contract, integration) + Playwright E2E; existing fake adapters (`FakeRecon/Scan/Verify`, fake Cybermes/ARTEX fixtures) are reused

**Target Platform**: Linux (WSL2 Ubuntu) single pilot host, Docker for packages and lab targets

**Project Type**: web service + React UI monorepo (`apps/*`, `packages/*`)

**Performance Goals**: readiness completes in under 5 minutes (SC-001 allows 30 including operator steps); per-phase run timeout 15 min default; no added latency to gateway read routes

**Constraints**: single host; ARTEX loopback-only (`127.0.0.1:8787/8788`); egress restricted to approved IP/CIDR on `pt-assess`; no auto-exploit; audit write precedes every action

**Scale/Scope**: 2-user pilot; one workspace slug per user; 4 ordered phases (recon → scan → verify → report)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` is still the unratified template, so no constitutional
principles are defined. The effective gates are the repository ground rules in
`AGENTS.md` plus the design constraints in `hermes-dify-governance-v2.html`.

| Gate | Status | Notes |
|---|---|---|
| Every route imports deterministic guardrails; no bypass | PASS | Roles are reached only through existing `/strix`, `/sop`, `/artex/verify` routes that already call `gates()`, `rateLimit`, `acquireRun` |
| Audit written before the action; audit failure means no run | PASS | Enablement adds role/verification audit entries ahead of adapter calls; failure paths call `deny`/`failRun` |
| Denials audited with a stable reason; no path/secret leaks | PASS | New error codes reuse `errors.ts` taxonomy; secrets stay in env, never in artifacts |
| Scope/approval bound to scope hash; wildcard targets rejected | PASS | Unchanged; verification requires a completed scan on the same scope hash |
| Specs before code | PASS | This feature has spec + plan before implementation |
| No secrets or client data committed | PASS | Credentials referenced from `install/*.env` and env only |

No violations; Complexity Tracking is not needed.

## Project Structure

### Documentation (this feature)

```text
specs/003-cybermes-artex-roles/
├── plan.md              # this file
├── research.md          # Phase 0 decisions
├── data-model.md        # Phase 1 entities and transitions
├── quickstart.md        # Phase 1 runnable validation guide
├── test-plan.md         # unit + contract + integration + E2E cases
├── contracts/
│   └── role-verification.md   # API contract + error taxonomy
└── tasks.md             # Phase 2 (/speckit.tasks, not created here)
```

### Source Code (repository root)

```text
apps/
├── gateway/src/            # unchanged except config (.env) for DIFY_MODE/API key
└── orchestrator/src/
    ├── config.ts           # read-only: already exposes cybermes/artex/strix env
    ├── server.ts           # adapter selection + live-mode readiness gate
    ├── phases/{gates,state}.ts
    └── routes/{strix,verify,sop,reports}.ts

packages/
├── services/src/
│   ├── mcp-cybermes.ts     # Cybermes SOP adapter (allowlist + probe)
│   ├── artex-client.ts     # ARTEX verify adapter (login, task, findings)
│   ├── strix-cli.ts        # recon/scan adapter (unchanged)
│   └── errors.ts           # extend error taxonomy for role failures
├── install/src/probes.ts   # readiness per role (already probes all three)
└── store/src/              # hints/, verified/, reports/ repos (unchanged)

tests/
├── unit/services/          # adapter + policy units
├── contract/install/       # readiness schema contract
├── integration/packages/   # orchestrator routes with fake HTTP/MCP
└── e2e/install/            # Playwright live/stub gating journeys
```

**Structure Decision**: extend the existing monorepo in place; no new packages.
Cybermes/ARTEX/Strix adapters and the readiness probes already exist, so the work
is enablement, enforcement of the verification/report rules, error handling, and
test coverage rather than new architecture.

## Role Enablement

- Enablement is env-driven, documented in `quickstart.md`, applied with the
  documented restart (FR-011): `LIVE_PACKAGES=1`, `CYBERMES_MCP_COMMAND`,
  `STRIX_COMMAND` + `STRIX_LLM` + `LLM_API_KEY`, `ARTEX_URL` + `ARTEX_TOKEN`,
  `DIFY_MODE=live` + `DIFY_API_KEY`.
- Mandatory role for a report-producing run: ARTEX. Cybermes is advisory and its
  absence is recorded, not fatal (FR-002).
- Orchestrator startup in live mode already refuses to boot without a `ready`
  readiness file; that gate stays the single source of truth.

## Error Handling

| Failure | Detection | Behavior | Audited reason |
|---|---|---|---|
| ARTEX env absent | `defaultAdapters` yields no verify adapter | `/artex/verify` → 502 `assessment_failed`; no report | `assessment_failed` |
| ARTEX login/token rejected | `ArtexClient.login` false | verify run fails closed; no verified writes; no report | `auth_failed` |
| ARTEX unreachable/timeout | request timeout / network error | verify run fails closed with retry hint; report blocked | `transport_error` |
| ARTEX returns malformed payload | schema/shape validation | treat as `bad_response`; no verified writes | `bad_response` |
| Finding not reproducible | ARTEX verification result | finding → `cannot confirm`; excluded from report and counted | `unverified` (per finding) |
| Verification without completed scan / other scope hash | phase gate | reject before adapter call | `phase_order` / `scope_mismatch` |
| Cybermes binary/missing command | readiness + `probe()` | readiness fails the role; ready gate refuses live mode | `not_ready` |
| Cybermes exposes non-allowlisted tool | allowlist check | call refused, guidance skipped, run continues | `tool_not_allowed` |
| Cybermes crash mid-run | MCP session error | SOP hints omitted; run continues, documented in report notes | `guidance_unavailable` |
| Audit write fails | store throws | action refused before adapter invocation | `audit_unavailable` |
| Rate limit / concurrent run | guardrails | 429 / 409, deny recorded | `rate_limited` / `phase_conflict` |

Implementation notes:
- Extend `packages/services/src/errors.ts` with `assessment_failed`,
  `auth_failed`, `transport_error`, `bad_response`, `not_ready`,
  `tool_not_allowed`, `guidance_unavailable`; keep existing `Result` shape.
- `ArtexClient` returns `Result` errors instead of throwing into the route; the
  verify route maps them to `failRun` + audit and never writes `verified/`.
- Report builder filters `verified/` only; writes `report.json` with
  `excluded_unverified: <count>`.

## Test Strategy

Full case list in [test-plan.md](./test-plan.md). Layers:
- **Unit**: adapter parsing/allowlist, verification policy (verified vs cannot
  confirm), report filtering, error mapping, readiness role gating.
- **Contract**: readiness schema and verification payload/error schema remain valid.
- **Integration**: orchestrator routes with fake MCP/HTTP packages, covering happy
  path, partial verification, ARTEX down, Cybermes down, phase-order and scope
  mismatches, audit-before-action.
- **E2E (Playwright)**: stub mode journey, live-gated refusal with degraded
  readiness, and a scripted live acceptance path against the lab target.

## Re-check (post-design)

All gates still PASS: no new routes, adapters stay behind guardrails, no secrets in
artifacts, verification remains the only path to `verified/`, and the report is
immutable and per-slug.
