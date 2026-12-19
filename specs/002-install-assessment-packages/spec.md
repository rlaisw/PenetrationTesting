# Feature Specification: Install Assessment Packages

**Feature Branch**: `002-install-assessment-packages`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: ": install all related packages based on the above chat converstation"

## Clarifications

### Session 2026-12-15

- Q: Who chooses the exact Strix, Cybermes, and ARTEX versions and sources for this installation? → A: Operator supplies exact pinned versions, sources, and checksums; installation uses them verbatim.
- Q: Where does the ARTEX component and the REST/token API the Orchestrator will call come from? → A: The operator provides the ARTEX compose stack and its documented loopback REST/token contract; the Orchestrator adapts to that contract.
- Q: Which target should the acceptance engagement test against? → A: A deliberately vulnerable local lab target supplied by the operator and included in the approved scope.
- Q: What should the standard rollback do with ARTEX/PostgreSQL volumes and package data? → A: Preserve volumes and data by default; deletion requires a separate explicit purge action.
- Q: Which LLM provider should the installed Strix CLI use for its runs? → A: An operator-provided LLM endpoint and key held in the host secret store.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Install and start the live assessment stack (Priority: P1)

An operator installs the pinned Cybermes, Strix, and ARTEX components on the
pilot host, wires them to the Orchestrator, and runs the readiness check. The
stack reports every component version, transport, reachability, write lane, and
token state.

**Why this priority**: Nothing beyond fake mode works until the real packages are
installed and reachable through their correct transports.

**Independent Test**: From a clean host and the runbook alone, install the pinned
artifacts, start the stack, and get an all-green readiness report.

**Acceptance Scenarios**:

1. **Given** a host with Docker and the pinned artifacts, **When** the operator
   follows the install runbook, **Then** Cybermes, Strix, and ARTEX start and the
   readiness check reports each component as available.
2. **Given** a missing component, version, token, or lane, **When** readiness
   runs, **Then** it fails with a specific reason and the system refuses live
   mode.
3. **Given** a running stack, **When** the operator restarts the host, **Then**
   the documented startup restores the same readiness state.

---

### User Story 2 - Production identity and secrets (Priority: P1)

An operator configures the Entra ID app registration, rotates session, approval,
and internal-assertion secrets, and starts the Gateway in production mode.

**Why this priority**: Live runs require real identity and non-default secrets;
the pilot cannot use fake auth.

**Independent Test**: Start in production with Entra configured — login succeeds
and fake/default-secret startup is refused.

**Acceptance Scenarios**:

1. **Given** a valid Entra tenant, app registration, and rotated secrets, **When**
   the Gateway starts in production, **Then** a user signs in through Entra and
   receives a Secure session.
2. **Given** fake auth or development secrets, **When** production startup is
   attempted, **Then** it refuses to start.
3. **Given** a revoked user, **When** they call any route after restart, **Then**
   every route denies and the denial is audited.

---

### User Story 3 - Run a real engagement (Priority: P2)

An operator runs recon, scan, verification, and a report against an authorised
test target using the real packages.

**Why this priority**: This is the proof that the installed stack produces
trustworthy output end to end.

**Independent Test**: One approved scope on a provided test target completes the
pipeline and publishes a report containing verified findings only.

**Acceptance Scenarios**:

1. **Given** the live stack and an approved scope, **When** recon, scan, and
   verification run, **Then** Strix writes recon/scan hints, ARTEX writes verified
   findings, and the report contains no unverified hint.
2. **Given** an out-of-scope or wildcard target, **When** a run is requested,
   **Then** it is refused and audited.
3. **Given** a package timeout or failure, **When** a phase runs, **Then** the
   phase fails, no partial finding is promoted, and the failure is audited.

---

### User Story 4 - Verify package and egress isolation (Priority: P2)

An operator proves the packages cannot be reached by users and can only reach
approved targets.

**Why this priority**: The architecture's safety claim depends on isolation, not
just configuration.

**Independent Test**: From another host/browser, ARTEX ports are unreachable;
Cybermes makes no outbound connections; a non-scope target is blocked.

**Acceptance Scenarios**:

1. **Given** the running stack, **When** a non-loopback client scans ARTEX ports,
   **Then** none are reachable; only the Orchestrator token works on loopback.
2. **Given** Cybermes running, **When** the pilot is monitored, **Then** it makes
   no outbound network calls and only writes `hints/sop/`.
3. **Given** a target outside the approved scope, **When** an assessment package
   attempts to reach it, **Then** the network rule blocks it and the denial is
   recorded.

---

### User Story 5 - Live assistant and rollback (Priority: P3)

An operator connects the existing “Penetration Testing” Dify app and can roll the
stack back cleanly.

**Why this priority**: Assistant UX is valuable but secondary; rollback protects
the host.

**Independent Test**: Chat and intake work through the Gateway; rollback stops
and removes the package stack without leaving listeners.

**Acceptance Scenarios**:

1. **Given** the Dify app's service API key, **When** a user chats, **Then** the
   Gateway proxies to Dify and its tools call the Gateway; direct calls produce
   the same decisions.
2. **Given** an installed stack, **When** rollback runs with confirmation, **Then**
   containers and package services stop, ports close, and audit/report artifacts
   are preserved or archived.
3. **Given** a rollback, **When** readiness runs, **Then** it reports live mode
   unavailable instead of a false green.

---

### Edge Cases

- Pinned artifact unavailable, checksum mismatch, or upstream version drift.
- Docker daemon unavailable or the sandbox cannot start.
- A required license or LLM/API key is missing or expired.
- Port `:8787`, `:8788`, or `:5432` already in use.
- ARTEX PostgreSQL volume lost or corrupted.
- Strix sandbox cannot reach an approved target (egress too strict).
- ARTEX token rotated or expired.
- Cybermes MCP tool renamed or removed upstream.
- Package upgrade incompatible with the Orchestrator adapter contract.
- Host reboot before stack auto-start completes.
- Disk full while ARTEX/Strix writes evidence.
- Loopback binding misconfigured, exposing a package port on the LAN.
- Wildcard scope target submitted (must be rejected consistently).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Installation MUST be reproducible from operator-supplied pinned
  artifacts and checksums and documented commands, with no undocumented manual
  steps; missing or mismatched pins MUST block installation.
- **FR-002**: Cybermes MUST run as a pinned offline MCP child with no listening
  port, no outbound network, knowledge-only allowlisted tools, and write access
  only to `hints/sop/`.
- **FR-003**: Strix MUST be installed as the pinned headless CLI, run once per
  phase in its own Docker sandbox, write only the matching recon/scan hint lane,
  and use the operator-provided LLM endpoint/key from the secret store, with no
  cloud control plane.
- **FR-004**: The operator-supplied ARTEX compose stack (panel, recording proxy,
  PostgreSQL, runner/worker/egress containers, documented tokenised REST API)
  MUST run on loopback only, with turbo OFF and one company per slug; the
  Orchestrator MUST be its only client and it MUST be the only writer to
  `verified/`. A missing or undocumented API contract MUST block live mode.
- **FR-005**: The Orchestrator MUST speak each component's real transport —
  spawned Strix CLI per phase, MCP stdio for Cybermes, tokenised loopback REST for
  ARTEX — and MUST refuse to run when a transport or health check fails.
- **FR-006**: Egress MUST be enforced at the network layer for the assessment
  sandbox/worker path: assessment traffic may reach only approved scope
  hosts/IPs/CIDRs, package LLM traffic may reach only the configured provider
  endpoint, and all else is denied; rules are cleaned up after each run.
- **FR-007**: Production startup MUST require Entra ID configuration and rotated
  session/approval/assertion secrets, and MUST refuse fake auth or defaults.
- **FR-008**: The existing Dify app “Penetration Testing” MUST be wired live with
  its service key held server-side; its tools call the Gateway, and it remains a
  non-security UX layer.
- **FR-009**: A readiness check MUST report each component's version, transport,
  reachability, lane access, and token/secret presence, and MUST block live mode
  when any required item is missing.
- **FR-010**: One acceptance engagement on the operator-supplied local lab target
  (included in the approved scope) MUST complete recon → scan → verify → report,
  publish verified findings only, and leave a verifiable audit chain.
- **FR-011**: Isolation MUST be demonstrable: ARTEX ports unreachable from
  non-loopback clients, Cybermes with zero outbound connections, and cross-slug
  reads denied.
- **FR-012**: A documented rollback MUST stop and remove package containers and
  services, close their ports, and preserve volumes, audit, and report artifacts
  by default; deleting volumes requires a separate explicit purge action.
- **FR-013**: Secrets and licenses MUST be supplied from the host secret store and
  MUST NOT be written to the repository, slug folders, or logs.
- **FR-014**: Package timeouts, non-zero exits, MCP errors, and stack outages MUST
  fail the phase closed, with an audit entry and no partial verified result.

### Key Entities

- **Installation manifest**: pinned artifact names, versions, checksums, expected
  ports/transports, and required secrets/licenses.
- **Readiness record**: per-component status (version, reachability, lane, token)
  and the overall live-mode verdict.
- **Egress rule set**: approved target addresses, bridge/interface, apply/cleanup
  result, and denial evidence.
- **Acceptance evidence**: the test engagement, artefacts, report hashes, and
  audit-chain verification result.
- **Rollback record**: services/containers stopped or removed, volumes preserved
  by default (or explicitly purged), ports closed, and preserved data locations.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A fresh host reaches an all-green readiness report from the runbook
  alone with zero undocumented steps.
- **SC-002**: Readiness reports every required component and blocks live mode in
  100% of missing-component, missing-token, or missing-lane cases.
- **SC-003**: One acceptance engagement on the provided test target publishes a
  report containing at least one verified finding and zero unverified hints.
- **SC-004**: 100% of out-of-scope, wildcard, and revoked-user attempts are refused
  and audited during acceptance.
- **SC-005**: A non-loopback port scan finds zero reachable ARTEX ports, and
  Cybermes records zero outbound connections.
- **SC-006**: Production startup refuses fake auth and development secrets in
  100% of tested configurations.
- **SC-007**: The audit chain for the acceptance engagement verifies after every
  phase and after retest.
- **SC-008**: Rollback leaves zero package containers running and zero package
  ports listening.
- **SC-009**: Assistant and direct Gateway paths produce the same allow/deny
  decisions in the acceptance run.
- **SC-010**: Two installs using the same pinned artifacts reach the same
  readiness state.

## Assumptions

- The pilot runs on one WSL Ubuntu host with Docker and root available for
  network rules and package containers.
- The operator supplies exact pinned Strix, Cybermes, and ARTEX artifacts,
  sources, checksums, licenses, and LLM keys before installation; this feature
  does not choose versions.
- The package transports and ports match the connectivity diagram: Cybermes MCP
  stdio, Strix CLI `-n` per phase, ARTEX REST `:8787`, proxy `:8788`, PostgreSQL
  `:5432`, loopback-only, turbo OFF. The operator supplies the ARTEX stack and
  its API contract, plus the Strix LLM endpoint and key.
- An authorised local lab target exists for the acceptance engagement and is
  included in the approved scope.
- Entra ID tenant/app values and production secrets are available.
- The “Penetration Testing” Dify app and its service API key exist.
- No package may reach cloud services; no Strix Cloud or auto-installers.
- Out of scope: multi-host/HA deployment, production per-user containers,
  automated exploitation, user access to ARTEX UI, billing.

## Out of Scope

- Choosing or publishing package versions.
- Mining or exploiting findings beyond evidence-based verification.
- Multi-tenant cloud hosting or per-user isolated hosts (pilot single host).
- Changes to the user-facing product behaviour already specified in feature 001.
