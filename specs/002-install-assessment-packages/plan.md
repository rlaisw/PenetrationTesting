# Implementation Plan: Install Assessment Packages

**Branch**: `002-install-assessment-packages` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-install-assessment-packages/spec.md`,
plus the operator's sources: Cybermes `https://github.com/Zyrexnn/Cybermes`, Strix
`https://github.com/usestrix/strix`, ARTEX pinned GHCR compose (source checked from
`https://github.com/BaaRai/ARTEX`).

## Summary

Install the pinned real assessment packages on the pilot host and wire them to the
existing control plane: Cybermes as an offline MCP stdio child, Strix as a headless
per-phase CLI with its own Docker sandbox, and ARTEX as the pinned loopback-only
GHCR compose stack that owns verification. Replace the feature-001 HTTP Strix
adapter with a CLI adapter, add a tokenised ARTEX client, extend the Cybermes MCP
client with tool discovery/allowlist, and add installation-manifest, readiness,
egress, acceptance, and rollback tooling. Deliver a unit/contract/integration/E2E
test plan plus the error-handling matrix.

## Technical Context

**Language/Version**: Node.js 22/TypeScript 5 (existing services); Go 1.23+ (Cybermes
binary); Python 3.11+ via pipx (Strix 1.8.1)

**Primary Dependencies**: existing feature-001 stack; `strix-agent==1.8.1`;
`cybermes-mcp` built from the pinned Cybermes commit; ARTEX GHCR images pinned to
`ARTEX_IMAGE_TAG` (0.7.1 default); PostgreSQL 16 (ARTEX internal); Docker Compose v2
+ buildx

**Storage**: existing per-workspace filesystem; ARTEX Postgres + volumes; install
manifest and readiness reports under `install/` (host-local); secrets stay in the
host secret store/env

**Testing**: Vitest unit/contract/integration; Playwright E2E; fake MCP stdio
child, fake `strix` executable, fake ARTEX HTTP; gated live smoke with
`LIVE_PACKAGES=1`

**Target Platform**: single WSL Ubuntu host, loopback-only package services,
dedicated assessment Docker bridge

**Project Type**: installer/integration layer added to the existing monorepo web
application

**Performance Goals**: readiness < 60 s; phase start < 5 s after readiness; ARTEX
health < 1 s; package run duration external and recorded, not bounded

**Constraints**: pinned sources/digests/checksums; Cybermes offline/no port; Strix
CLI + sandbox; ARTEX loopback + turbo OFF + one company per slug; egress only
approved scope + configured LLM host; fail closed; no cloud package services

**Scale/Scope**: one host, two pilot users, one local lab target, one live
acceptance engagement

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` is the unfilled template; no formal principles are
ratified. The feature-001 invariants plus this spec are adopted as the gates:

| Gate | Pass? | How |
|---|---|---|
| Operator-pinned artifacts/checksums; no floating versions | PASS | Manifest schema requires revision + version; ARTEX digest; installer refuses mismatches |
| Cybermes offline, MCP-only, knowledge tools | PASS | Go binary child, tools/list allowlist, no network route |
| Strix CLI per phase, sandbox, lane writes | PASS | `CliStrix` adapter, sandbox on assessment bridge, parser maps to one lane |
| ARTEX loopback, token, turbo off, one company/slug | PASS | GHCR compose, service token, `turbo:false`, slug→company invariant |
| Egress only scope + LLM host | PASS | Bridge plan schema; wildcard rejection; sandbox/worker coverage |
| Fail closed, audited, verified-only | PASS | Error taxonomy; readiness gate; no export on failure |
| Production identity/secrets | PASS | Reuse feature-001 Entra guards; secrets by reference |

No violations. Complexity Tracking is empty.

## Project Structure

### Documentation

```text
specs/002-install-assessment-packages/
├── plan.md · spec.md · research.md · data-model.md · quickstart.md · test-plan.md
├── checklists/requirements.md
└── contracts/
    ├── installation-manifest.schema.json
    ├── readiness.schema.json
    ├── egress-plan.schema.json
    └── package-adapters.md
```

`tasks.md` follows from `/speckit.tasks`.

### Source Code

```text
packages/install/
├── src/manifest.ts          # pins, checksums, digests, validation
├── src/readiness.ts         # probes + verdict
├── src/errors.ts            # install/transport/package/policy taxonomy
└── src/index.ts

packages/services/src/
├── strix-cli.ts             # CliStrix: spawn -n, parse strix_runs/<run>
├── artex-client.ts          # JWT auth, create/poll task, export findings
├── mcp-cybermes.ts          # + tools/list discovery + allowlist + mapping
└── index.ts

apps/orchestrator/src/
├── runtime/egress.ts        # bridge rules incl. LLM host, cleanup
├── routes/strix.ts          # use CliStrix; no transport assumptions change
├── routes/verify.ts         # use ArtexClient
└── runtime/containers.ts    # sandbox/bridge helpers

scripts/install/
├── install-cybermes.sh
├── install-strix.sh
├── install-artex.sh
├── apply-egress.sh
├── readiness.ts
└── rollback.sh

tests/
├── unit/install/ · unit/services/ · unit/egress/
├── contract/install/ · contract/artex/
├── integration/install/ · integration/packages/
└── e2e/install/ (installer dry-run, gated live acceptance)
```

**Structure Decision**: Installer logic becomes its own package; each real transport
is isolated behind the existing adapter interfaces so guardrails/orchestrator phase
logic stay unchanged. Installation manifests and readiness reports are host-local
artifacts, never committed.

## Phase 0: Research

`research.md` resolves pinning/provenance, each package's real transport and output,
adapter changes, egress on the assessment bridge, readiness, secrets, lab target,
error taxonomy, rollback, and testing. No `NEEDS CLARIFICATION` remains.

## Phase 1: Design

- `data-model.md`: installation manifest, pins, readiness, adapter runs, ARTEX
  tasks, hint mappings, egress plan, acceptance, rollback, invariants.
- `contracts/installation-manifest.schema.json`, `readiness.schema.json`,
  `egress-plan.schema.json`, `package-adapters.md`.
- `test-plan.md`: unit, contract, integration, E2E, error matrix, exit criteria.
- `quickstart.md`: install, readiness, acceptance, isolation checks, rollback.

### Error handling

Every failure maps to the stable taxonomy (install / transport / package / policy),
is audited before the response, and fails the phase closed; no partial hint or
verified finding is promoted. Readiness blocks live mode with a specific reason.
Installer errors never print secret values.

### Post-Design Constitution Re-Check

PASS. Pins, transports, isolation, egress, fail-closed behavior, and rollback remain
aligned with the spec; no complexity exceptions.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | — | — |
