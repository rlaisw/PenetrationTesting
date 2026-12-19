# Package Adapter Contracts

**Feature**: `specs/002-install-assessment-packages`
**Date**: 2026-12-15

Existing adapter interfaces from feature 001 stay unchanged:
`ReconAdapter`, `ScanAdapter`, `SopAdapter`, `VerifyAdapter`. This document pins
how each real package fills them.

## Cybermes (`SopAdapter`, MCP stdio)

- Command: the pinned Go binary `cybermes-mcp`, spawned by the Orchestrator.
- Handshake: `initialize` → `notifications/initialized` → `tools/list`.
- Allowlist: keep only knowledge/playbook tools; reject any tool that can execute
  commands, record traffic, write reports, or reach the network.
- Call: invoke the pinned knowledge tool with `{query, scope}`-style arguments
  discovered from `tools/list`; map results to `Hint` documents with
  `source_package: cybermes`, `phase: sop`, target inside the approved scope.
- Failure: handshake error, missing allowlisted tool, malformed result, timeout →
  `Err` (`upstream_failed` / `invalid_output`), no hint writes.
- Offline: the child has no port and no network route; a probe confirms zero
  egress during readiness and acceptance.

## Strix (`ReconAdapter`, `ScanAdapter`, CLI + Docker sandbox)

- Command: `strix -n --target <target>` (one target or a target list derived from
  the approved scope; scan uses only recon-discovered assets).
- Environment: `STRIX_LLM`, `LLM_API_KEY` from the secret store; `strix-agent`
  version must equal the pin.
- Sandbox: Strix's Docker sandbox joins the assessment bridge; egress allowlist
  covers scope addresses and the LLM host.
- Output: run directory `strix_runs/<run>/`; parser reads `vulnerabilities.json`
  and report artifacts from the pinned version, then maps them to unverified
  `Hint` documents in `hints/recon/` or `hints/scan/`.
- Non-zero exit: parse what exists, mark the phase failed, promote nothing.
- Timeout: kill the CLI and sandbox, record `timeout`, clean egress rules.

## ARTEX (`VerifyAdapter`, pinned REST)

- Deployment: GHCR compose, `ARTEX_IMAGE_TAG` pinned, turbo OFF, one company per
  slug, loopback `127.0.0.1:8787/8788`, PostgreSQL internal.
- Auth: dedicated service account JWT from `ARTEX_TOKEN`; refresh on 401 once,
  then fail closed.
- Lifecycle: create a task for the slug/company with the current scope, poll until
  terminal, download findings/artifacts, map verified findings to `VerifiedFinding`
  for `verified/`.
- Invariants: one company per slug; `turbo` false; only the Orchestrator calls the
  API; no user/browser access.
- Failure: 401/403 → auth error; 409 → phase conflict; 5xx/timeout → package
  failure; nothing is exported from a failed/cancelled task.

## Readiness probes

Each adapter exposes a probe used by `packages/install`:

| Package | Probe |
|---|---|
| Cybermes | spawn, handshake, `tools/list` allowlist check, version string |
| Strix | `strix --version` equals pin, Docker sandbox image present, LLM env present |
| ARTEX | `GET /api/health` ok, auth works, company mapping available, loopback only |
| Egress | bridge exists, planned rules reference only resolved scope + LLM host |
