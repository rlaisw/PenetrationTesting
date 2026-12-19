# Feature Specification: Enable Cybermes and ARTEX Roles

**Feature Branch**: `003-cybermes-artex-roles`

**Created**: 2026-12-16

**Status**: Draft

**Input**: User description: "Enable Cybermes and ARTEX function and features and apply the role to the 'Penetration Testing'", referencing the governance design in `hermes-dify-governance-v2.html` (v2.1).

## Clarifications

### Session 2026-12-16

- Q: When ARTEX completes verification but some findings cannot be confirmed, what should the published report contain? → A: Verified findings only, plus an appendix count of hints excluded as unverified; the run succeeds.
- Q: Which package roles are mandatory for a report-producing run? → A: ARTEX is mandatory; Cybermes is optional guidance so a missing knowledge source never blocks a run.
- Q: What evidence standard must ARTEX meet before marking a finding verified? → A: ARTEX must reproduce the finding independently (scripted re-execution); findings that cannot be reproduced stay "cannot confirm" and are excluded from confirmed results.
- Q: Does enabling the roles require changing the Penetration Testing assistant app? → A: No; the assistant stays a user-experience layer and the roles are enabled and enforced server-side.
- Q: How does an operator enable or disable the roles? → A: Documented configuration plus the documented restart, with no source edits and no UI toggle.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Operator enables the live package roles (Priority: P1)

An operator turns on the Cybermes and ARTEX roles for the Penetration Testing
workspace so that a run is performed by the approved assessment packages instead
of ad-hoc scanning. The operator sees component readiness for each role and is
refused live operation until every required role is available.

**Why this priority**: Without this, the assistant and orchestrator fall back to
fake adapters and the governance design's verification stage does not exist.

**Independent Test**: On the pilot host, enable the roles, start the stack, and
obtain a readiness result that reports Cybermes (knowledge, tool allowlist),
Strix (recon/scan), and ARTEX (verification, token, loopback) as available.

**Acceptance Scenarios**:

1. **Given** the stack running with fake adapters, **When** the operator enables
   the Cybermes and ARTEX roles, **Then** readiness reports both roles available
   and live operation is permitted.
2. **Given** a role that is unreachable, lacks its credential, or fails its role
   probe, **When** readiness runs, **Then** the result names the failing role and
   live operation is refused.
3. **Given** the roles enabled, **When** the stack restarts, **Then** the
   documented startup restores the same readiness state without reconfiguration.

---

### User Story 2 - Assistant run uses Cybermes and ARTEX end-to-end (Priority: P1)

A user submits an approved scope through the Penetration Testing assistant. The
run proceeds recon, then scan, then verification; Cybermes contributes its
knowledge/SOP guidance during the run and ARTEX verifies the scan evidence before
anything reaches the report.

**Why this priority**: This is the core value: findings must be produced and
verified by the roles the design assigns, not by a single unverified scanner.

**Independent Test**: Run one approved target end-to-end and confirm the report
contains only ARTEX-verified findings and the run shows Cybermes guidance usage.

**Acceptance Scenarios**:

1. **Given** an approved scope and enabled roles, **When** the run executes,
   **Then** recon completes before scan, and verification runs only after scan.
2. **Given** findings from scan, **When** verification completes, **Then** the
   report includes only findings that ARTEX verified and states in an appendix
   how many hints were excluded as unverified.
3. **Given** a scan-produced hint that failed verification, **When** the report
   is built, **Then** it does not appear as a confirmed finding and its details
   are not published, only the excluded count.
4. **Given** the assistant is used for the same run, **When** the user interacts
   with it, **Then** the assistant cannot bypass scope, approval, or phase gates.

---

### User Story 3 - Role write boundaries are enforced and auditable (Priority: P2)

An auditor/operator reviews a completed run and can confirm each package wrote
only to its assigned lane and that every action was recorded before execution.

**Why this priority**: The design's guarantee is deterministic enforcement outside
the assistant; without proof the roles are decorative.

**Independent Test**: After one run, inspect the per-workspace artifacts and the
audit chain to confirm lane separation, ordering, and denial records.

**Acceptance Scenarios**:

1. **Given** a completed run, **When** artifacts are inspected, **Then** Cybermes
   output exists only in its knowledge lane, Strix output only in the recon/scan
   lanes, and ARTEX is the only producer of verified findings.
2. **Given** any allow/deny decision, **When** the audit chain is verified, **Then**
   the entry precedes the action and every denial carries a stable reason.
3. **Given** a user's workspace, **When** another user requests its artifacts,
   **Then** the request is denied and audited.

---

### Edge Cases

- ARTEX becomes unreachable after scan but before verification: findings remain
  unverified and the run fails closed rather than producing a report.
- Cybermes returns a tool outside its knowledge allowlist: the call is refused and
  the denial is audited; the run continues without that guidance.
- The same hint is produced twice (recon and scan): it is deduplicated or the
  later verified result supersedes the earlier unverified one.
- Verification is requested without a completed scan on the same approved scope:
  the orchestrator rejects it as a phase-order violation.
- Two users run concurrently: each run stays within its own workspace and its own
  approval; one user's evidence never appears in the other's report.
- Readiness passes but the credential expires mid-run: the run stops with a
  package-failure result, and no partial report is published.
- Verification runs to completion but a finding cannot be reproduced: that finding
  is excluded and counted in the appendix; the report is still published.
- Cybermes is disabled or unavailable: the run proceeds and the report notes that
  knowledge guidance was not available.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Operators MUST be able to enable or disable the Cybermes (knowledge)
  and ARTEX (verification) roles independently of other packages.
- **FR-002**: The system MUST report per-role readiness (availability, transport,
  credential presence, and role-specific probe result) and MUST refuse live
  operation when a mandatory role is not ready. ARTEX is mandatory for a
  report-producing run; Cybermes is optional guidance.
- **FR-003**: Cybermes MUST be used only as a knowledge/SOP provider through its
  allowlisted tool interface; it MUST NOT execute autonomous commands or write
  outside its knowledge lane.
- **FR-004**: ARTEX MUST verify scan-derived findings and MUST be the only writer
  of verified findings for a workspace.
- **FR-005**: The report builder MUST include only findings that passed ARTEX
  verification; unverified findings MUST be excluded from confirmed results and
  represented only as an excluded count in the report appendix.
- **FR-006**: The orchestrator MUST enforce recon → scan → verification ordering
  for the same approved scope, and MUST reject out-of-order requests.
- **FR-007**: The Penetration Testing assistant MUST remain a user-experience
  layer only and MUST NOT be able to bypass scope validation, approval, or phase
  gates.
- **FR-008**: Every allow and deny decision, including package invocation,
  verification, and report build, MUST be audited before the action executes,
  with a correlation ID spanning the run.
- **FR-009**: Role outputs MUST be isolated per workspace/user; a user MUST NOT
  read another user's guidance, evidence, or verified findings.
- **FR-010**: Package credentials and tokens MUST never be written to workspace
  artifacts or logs.
- **FR-011**: The operator MUST enable or disable each role through documented
  configuration plus the documented restart, without editing source code and
  without a user-interface toggle.
- **FR-012**: If verification cannot run to completion (ARTEX unavailable or a
  package failure), the system MUST fail the run closed with a stable failure
  reason and MUST NOT publish a report; this is distinct from individual findings
  that fail reproduction, which are excluded and counted.
- **FR-013**: ARTEX MUST independently reproduce a finding (scripted re-execution)
  before recording it as verified; findings that cannot be reproduced MUST be
  recorded as "cannot confirm" and MUST NOT be counted as verified.
- **FR-014**: Enabling the roles MUST NOT require changes to the Penetration
  Testing assistant application; the assistant remains a user-experience layer
  while enablement and enforcement happen server-side.

### Key Entities *(include if feature involves data)*

- **Package role**: an enabled assessment package with its purpose, interface,
  allowed write lane, and readiness state.
- **Readiness record**: per-role result with component, check, status, and detail.
- **Approval**: permission for one run, bound to the approved scope and expiry.
- **Hint**: a scan/recon observation, either verified or unverified.
- **Verified finding**: a hint that passed verification, with evidence and
  severity.
- **Report**: the immutable output containing only verified findings plus a
  labeled remediation draft.
- **Audit entry**: append-only record of decision, actor, correlation ID, and
  reason.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An operator can enable both roles and obtain an all-required-roles
  ready state in under 30 minutes on the existing pilot host.
- **SC-002**: A single approved target completes recon → scan → verification with
  100% of report-confirmed findings carrying a verification record.
- **SC-003**: Zero findings reach a report without verification across the
  acceptance run (0 unverified findings reported as confirmed).
- **SC-004**: 100% of package invocations and verifications in the acceptance run
  have a preceding audit entry with a correlation ID.
- **SC-005**: 100% of attempted role-boundary violations (wrong lane, out-of-order
  phase, cross-user access) are refused and audited in the negative tests.
- **SC-006**: A run that loses the verification role mid-flight ends without a
  published report in 100% of attempts.
- **SC-007**: Re-running the documented startup restores readiness without manual
  reconfiguration (0 undocumented steps).

## Assumptions

- The governance design in `hermes-dify-governance-v2.html` is authoritative for
  roles, interfaces, and write lanes; this feature implements that design rather
  than redesigning it.
- The pilot remains single-host; per-user container isolation is out of scope.
- Strix (recon/scan), the Penetration Testing assistant app, and the existing
  scope/approval/audit mechanisms from features 001–002 are reused and not
  rebuilt.
- ARTEX verification requires a scan result on the same approved scope; no
  verification of ad-hoc findings is in scope.
- The operator supplies the role credentials from the host secret store; the
  feature must not embed or print them.
- The Penetration Testing assistant app is treated as unchanged; the feature
  enables and enforces roles server-side and exposes results through the existing
  authenticated routes.
- Cybermes guidance is advisory: its absence degrades guidance quality but does
  not block a report, while ARTEX verification is required for confirmed findings.
- No auto-exploit behavior is introduced; roles remain detection/verification
  oriented as in the design.
- The local lab targets from feature 002 remain the acceptance surface.
