# Phase 0 Research: Install Assessment Packages

**Feature**: `specs/002-install-assessment-packages`
**Date**: 2026-12-15
**Status**: Complete — no `NEEDS CLARIFICATION` remains.

## Sources inspected

- ARTEX: `https://github.com/BaaRai/ARTEX` at `62841c2`; GHCR compose with pinned
  `ARTEX_IMAGE_TAG` (default `0.7.1`), Postgres 16, panel `:8787`, proxy `:8788`,
  runner, JWT-authenticated `/api/*`, turbo approval mode, company scope.
- Strix: `https://github.com/usestrix/strix` at `394a652`, `strix-agent` **1.8.1**
  on PyPI; install via pipx/uv; `strix -n` headless; Docker sandbox pulled on first
  run; `STRIX_LLM` + `LLM_API_KEY`; results under `strix_runs/<run>/` incl.
  `vulnerabilities.json`.
- Cybermes: `https://github.com/Zyrexnn/Cybermes` at `657b5b2`, release **v3.5.1**;
  native Go MCP server `cybermes-mcp` (build `./cmd/cybermes-mcp`), JSON-RPC 2.0
  over stdio, ~14 tools, 200+ offline playbooks; Apache-2.0.

## 1. Pinning and provenance

- **Decision**: Every component is pinned to an operator-approved source + immutable
  revision (git commit or OCI digest) and, where applicable, a checksum. The
  installer writes these into an installation manifest and refuses unpinned or
  mismatched artifacts.
- **Rationale**: SC-010 reproducibility and FR-001.
- **Alternatives**: floating `latest` (unreproducible); version ranges (drift).

## 2. Cybermes (MCP stdio, offline)

- **Decision**: Build the Go binary from the pinned source:
  `go build -o tools/bin/cybermes-mcp ./cmd/cybermes-mcp` (Go 1.23+), point
  `CYBERMES_MCP_COMMAND` at it, spawn it as an Orchestrator child. On startup,
  discover `tools/list`, allowlist knowledge/playbook tools only, reject
  recon/record/report/exec tools, and write returned hints to `hints/sop/`.
  Run with no network namespace egress (offline) and no listening port.
- **Rationale**: Matches the connectivity diagram and FR-002; the MCP handshake is
  already implemented in `McpCybermes`.
- **Alternatives**: npm wrapper install (network at install, not pinned source);
  Docker sidecar (adds a network surface).

## 3. Strix (CLI + Docker sandbox)

- **Decision**: Install `strix-agent==1.8.1` with pipx from the pinned source/version;
  invoke `strix -n --target <approved target> [--instruction …]` once per phase.
  Set `STRIX_LLM` and `LLM_API_KEY` from the secret store. Map the run directory
  (`strix_runs/<run>/vulnerabilities.json` and report artifacts) into unverified
  hints: recon run writes `hints/recon/`, scan run writes `hints/scan/`.
  Strix's sandbox must join the assessment network so its egress is governed by
  the allowlist; LLM HTTPS goes only to the configured provider endpoint.
- **Rationale**: Strix has no HTTP service API; the current `HttpStrix` adapter is
  the wrong transport. Headless CLI output is the supported automation path.
- **Alternatives**: wrap Strix in a new HTTP service (extra surface); use Strix
  Cloud (explicitly forbidden).

## 4. ARTEX (pinned compose, API-driven)

- **Decision**: Run the GHCR compose stack with `ARTEX_IMAGE_TAG` pinned (0.7.1
  unless the operator pins another digest), all four images present (panel, runner,
  worker, egress proxy), loopback-only `127.0.0.1:8787/8788`, PostgreSQL internal
  only, turbo OFF, one company per slug. Authenticate with a dedicated service
  account/JWT from the secret store; create tasks via `POST /api/tasks`, poll task
  state, and export ARTEX's verified findings into `verified/`.
- **Rationale**: Matches the installed stack and FR-004; a REST client is the only
  supported integration.
- **Alternatives**: source checkout build (works, but GHCR pinning is requested);
  browser/UI automation (forbidden; UI hidden on loopback).

## 5. Adapter transport changes

- **Decision**: Replace the Strix HTTP adapter with `CliStrix`; keep `McpCybermes`
  but add tool discovery/allowlist and output mapping; add `ArtexClient` with
  JWT auth, task lifecycle, and verified export. Keep adapter interfaces from
  feature 001 (`ReconAdapter`, `ScanAdapter`, `SopAdapter`, `VerifyAdapter`) so
  the Orchestrator and guardrails do not change.
- **Rationale**: FR-005 and minimal disruption to the converged control plane.
- **Alternatives**: new orchestrator; per-package routes (more surface).

## 6. Egress

- **Decision**: Create a dedicated Docker bridge `pt-assess`; apply nftables rules
  for the bridge: allow only resolved scope addresses for assessment traffic and
  the configured LLM host for package LLM traffic, reject all other egress.
  ARTEX's own egress proxy additionally scope-checks worker traffic. Strix joins
  the bridge so its sandbox is covered. Rules are applied per run and flushed
  after; wildcard targets remain rejected.
- **Rationale**: FR-006, diagram's sandbox/worker paths.
- **Alternatives**: application-only URL checks (bypassable); per-run networks
  (heavier); relying only on ARTEX's proxy (does not cover Strix).

## 7. Readiness and installation manifest

- **Decision**: `packages/install` owns the manifest (pins/checksums), probes, and a
  readiness report: component version, transport, reachability, lane access, token
  presence, LLM key presence, egress capability. Live mode is refused unless all
  required checks pass.
- **Rationale**: FR-001, FR-009, SC-001/SC-002.
- **Alternatives**: ad-hoc install scripts (no audit/verdict); manual checklist.

## 8. Identity, secrets, and production

- **Decision**: Reuse feature 001's Entra/production guards; packages read secrets
  from the host secret store/env only. Strix LLM and ARTEX service credentials are
  not written to slug folders or logs.
- **Rationale**: FR-007, FR-013.
- **Alternatives**: per-workspace keys (leak risk); UI-only config (not scriptable).

## 9. Acceptance target

- **Decision**: A deliberately vulnerable local lab container on the assessment
  network is the only acceptance target. It is added to the approved scope and
  must produce at least one verified finding.
- **Rationale**: Safe, reproducible, no external authorization dependency.
- **Alternatives**: external host (needs written authorization); public test site
  (out of scope).

## 10. Error taxonomy and fail-closed behavior

- **Decision**: Distinguish install (missing pin/checksum/tool/lane), transport
  (CLI spawn, MCP handshake, ARTEX 401/409/5xx), package (non-zero exit, timeout,
  malformed output), and policy (scope/approval/egress). Every failure is audited,
  fails the phase, and never promotes partial output.
- **Rationale**: FR-014, feature 001 invariants.
- **Alternatives**: retries without audit; best-effort output (unsafe).

## 11. Rollback

- **Decision**: `scripts/install/rollback.sh` stops/removes ARTEX containers and the
  other package services, closes ports, preserves volumes/audit/reports; a separate
  `--purge-volumes` flag deletes package volumes after explicit confirmation.
- **Rationale**: FR-012 and the clarified volume policy.
- **Alternatives**: purge by default (data loss); stop-only (ports/containers remain).

## 12. Testing strategy

- **Decision**: Unit tests for manifest/checksums/readiness/Strix-output parser/
  MCP tool allowlist/egress planner/error mapping; contract tests for the manifest,
  readiness, and ARTEX client request shapes; integration tests with a fake MCP
  stdio server, a fake `strix` executable, and a fake ARTEX HTTP server; E2E
  installer dry-run and (gated) live acceptance on the lab target.
- **Rationale**: User explicitly requested unit + E2E; real packages are slow and
  external, so fakes cover failure modes deterministically.
- **Alternatives**: only live tests (flaky/slow); only mocks (no transport proof).

## Open but non-blocking

- Exact ARTEX task payload/finding schema comes from the installed API version;
  the `ArtexClient` isolates it and contract tests pin the mapping.
- Exact Strix `vulnerabilities.json` schema is pinned by the installed version;
  parser tests use captured fixtures from that version.
- Lab target choice (specific vulnerable image) is deployment config; the runbook
  records the pinned digest.
