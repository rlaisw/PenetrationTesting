# Feature Specification: Dual Scanner (Strix and ARTEX)

**Feature Branch**: `004-dual-scanner`

**Created**: 2026-12-17

**Status**: Draft

**Input**: User description: "Implement both Strix and ARTEX scanner" — both packages perform scanning and their candidates are merged so ARTEX verifies a richer set, while preserve the existing governance roles and report rules.

## Clarifications

### Session 2026-12-17

- Q: When ARTEX scanning is enabled, should it require its own approval separate from the existing scan approval? → A: One scan approval covers both scanners; each scanner invocation is still audited individually.
- Q: What should count as "the same candidate" when merging scan results? → A: Same target, endpoint, and weakness class (CWE when present, normalized label otherwise).
- Q: When both scanners are enabled, should they scan concurrently or in a fixed sequence? → A: Concurrently, each isolated; merge only after both complete or one fails.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Operator enables both scanners (Priority: P1)

An operator enables ARTEX scanning alongside Strix. A run performs recon, then both scanners
discover candidates for the approved scope, each writing to its own lane with provenance
recorded, and the candidates are merged into one de-duplicated list.

**Why this priority**: Without two scanners producing candidates, the feature adds nothing.

**Independent Test**: On an approved lab target, run recon and scan; confirm candidates exist
from both scanners, each carries its source, and duplicates are merged once.

**Acceptance Scenarios**:

1. **Given** both scanners enabled and an approved scope, **When** the scan phase runs,
   **Then** candidates from both scanners are stored with distinct source attribution.
2. **Given** overlapping candidates from both scanners, **When** merging completes,
   **Then** one candidate remains with both sources recorded.
3. **Given** one scanner disabled, **When** the scan phase runs, **Then** the other scanner
   proceeds and the run records reduced scanner coverage.

---

### User Story 2 - ARTEX verifies the merged candidate set (Priority: P1)

ARTEX receives the merged candidates and confirms or rejects each one. Verified findings reach
the report; each finding states whether verification was independent of its discoverer.

**Why this priority**: More candidates only matter if they are verified and traceable.

**Independent Test**: Run a full pipeline; confirm the report contains only verified findings,
each with provenance, and no unverified details.

**Acceptance Scenarios**:

1. **Given** merged candidates, **When** ARTEX verifies, **Then** every candidate receives a
   confirmed or rejected outcome with evidence.
2. **Given** a candidate discovered by ARTEX, **When** its finding is published, **Then** it is
   labeled self-verified (discoverer = verifier).
3. **Given** a candidate discovered by Strix, **When** its finding is published, **Then** it is
   labeled independently verified.
4. **Given** a candidate that cannot be reproduced, **When** the report is built, **Then** it is
   excluded and counted, never published as confirmed.

---

### User Story 3 - Scans stay safe and auditable (Priority: P2)

An auditor can confirm both scanners respected read-only constraints, scope, and per-lane writes,
and that every scan and merge decision was audited before it happened.

**Why this priority**: A second autonomous scanner doubles the blast radius if unconstrained.

**Independent Test**: Inspect one dual-scanner run: no state-changing actions, no out-of-scope
targets, lane separation intact, audit chain complete.

**Acceptance Scenarios**:

1. **Given** any scan, **When** actions are inspected, **Then** no state-changing or exploit
   action was taken and every target was inside the approved scope.
2. **Given** any scan or merge, **When** the audit chain is verified, **Then** the entry precedes
   the action and denials carry a stable reason.
3. **Given** ARTEX scanning is enabled, **When** artifacts are inspected, **Then** scan output
   exists only in its scan lane and verification remains the only writer of verified findings.

---

### Edge Cases

- ARTEX is unavailable: Strix scanning continues, the report notes reduced scanner coverage,
  and verification still fails closed because ARTEX remains the verifier.
- Strix is unavailable: ARTEX scanning continues, and the report notes reduced scanner coverage.
- Both scanners return the same candidate with different titles: they merge by target, endpoint,
  and weakness type, not by title text.
- A scanner returns a candidate outside the approved scope: it is rejected and audited; the run
  continues with the other scanner's output.
- The merged candidate volume exceeds what verification can process within the run budget: the
  remainder is excluded and counted, never silently dropped.
- A candidate is discovered by both scanners but verified as self-verified only: provenance keeps
  both sources, and the flag reflects the verifier relationship, not who else found it.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Operators MUST be able to enable or disable ARTEX scanning independently of its
  verification role and independently of Strix scanning. A single scan approval authorizes all
  enabled scanners for that run, and each scanner invocation is audited separately.
- **FR-002**: A scan phase MUST run recon first. Enabled scanners run concurrently against the
  approved scope derived from that recon manifest, each in its own isolated execution context, and
  candidates are merged only after both complete or one reports failure.
- **FR-003**: Each scanner MUST write candidate output only to its assigned scan lane and MUST
  record its source on every candidate.
- **FR-004**: The system MUST merge candidates from all enabled scanners into one list,
  de-duplicating by target, endpoint, and weakness class (CWE when present, normalized label
  otherwise), while retaining the set of discovering sources.
- **FR-005**: ARTEX MUST verify every merged candidate and MUST remain the only producer of
  verified findings.
- **FR-006**: Every published finding MUST state whether verification was independent of the
  discovering scanner or self-verified.
- **FR-007**: Reports MUST include only verified findings, an excluded count for unverified
  candidates, and per-source coverage so the contribution and status of each scanner are visible.
- **FR-008**: If one scanner fails, the run MUST continue with the remaining scanner and record
  reduced scanner coverage; if verification is unavailable, the run MUST fail closed with no
  report.
- **FR-009**: ARTEX scanning MUST be read-only: no exploit execution, no state-changing requests,
  no out-of-scope targets, and no lateral movement.
- **FR-010**: Scanner runs, merges, rejections, and verification decisions MUST be audited before
  they execute, with a correlation ID spanning the run.
- **FR-011**: Scanner output and findings MUST remain isolated per workspace; no user may read
  another user's candidates or findings.
- **FR-012**: Scanner credentials and tokens MUST never appear in candidate output, findings, logs,
  or reports.
- **FR-013**: The enabled scanner set and all scanning limits MUST be reproducible from documented
  configuration after a restart, without editing source code.
- **FR-014**: The Penetration Testing assistant MUST remain a user-experience layer; enabling a
  second scanner MUST NOT grant it any bypass of scope, approval, phase, or merge gates.

### Key Entities *(include if feature involves data)*

- **Scanner**: an enabled discovery package with source identity, assigned lane, scan limits,
  and readiness state.
- **Candidate**: one potential finding with target, endpoint, weakness type, provenance sources,
  and a stable identity used through merge and verification.
- **Merged candidate set**: the de-duplicated candidates handed to verification, with all sources
  preserved.
- **Verification outcome**: confirmed or rejected per candidate, with evidence and an
  independence indicator (independent vs self-verified).
- **Source coverage**: per-scanner status (ran, disabled, failed) and candidate contribution.
- **Report**: verified-only findings with provenance, excluded count, source coverage, and
  immutable publication.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An operator can enable ARTEX scanning and obtain an all-enabled-scanners ready state
  in under 30 minutes on the existing pilot host.
- **SC-002**: For an approved target, 100% of stored candidates carry a source attribution, and
  overlapping candidates appear exactly once in the merged set.
- **SC-003**: 100% of published findings are verified, and each states independent or
  self-verified verification.
- **SC-004**: A run with one scanner disabled or failed still produces a report (when verification
  is available) that records reduced scanner coverage in 100% of attempts.
- **SC-005**: Zero read-only violations and zero out-of-scope targets across the acceptance runs.
- **SC-006**: 100% of scan, merge, and verification decisions have a preceding audit entry with a
  correlation ID.
- **SC-007**: Re-running the documented startup restores the same enabled scanner set with zero
  undocumented steps.

## Assumptions

- ARTEX verifies candidates it discovered itself and labels those findings self-verified; a
  separate independent verifier for ARTEX-sourced candidates is out of scope for this feature.
- Candidates merge by target, endpoint, and weakness type; free-text titles are not identity.
- Both scanners keep existing scope, approval, audit, and lane discipline; this feature adds a
  scan role to ARTEX and a merge step, not a new control plane.
- Scan limits stay bounded per scanner and per run; excess candidates are excluded and counted.
- Read-only scanning is enforced as a product constraint even though ARTEX is an exploitation
  framework; any active exploitation remains out of scope.
- The pilot remains single-host, two-user, and loopback-bound to ARTEX.
- Reporting stays verified-only; a second scanner increases candidate breadth, not the definition
  of a confirmed finding.
