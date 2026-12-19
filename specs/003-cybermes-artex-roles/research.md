# Phase 0 Research — Enable Cybermes and ARTEX Roles

## 1. Enablement mechanism

- **Decision**: Enable roles through environment configuration plus the documented
  restart, gated by the existing `install/readiness.json` check at orchestrator and
  gateway startup.
- **Rationale**: FR-011 and FR-005 of feature 002 already use this path; it is
  reproducible, scriptable, and needs no new surface. Live mode already refuses to
  start unless readiness says `ready`.
- **Alternatives**: runtime UI toggle (new state, new authz surface, contradicts
  the single-host pilot); per-request config (nondeterministic, bypassable).

## 2. Which roles are mandatory

- **Decision**: ARTEX is mandatory for a report-producing run; Cybermes is
  advisory guidance. A degraded Cybermes is recorded but never blocks a run.
- **Rationale**: Verification is the design's integrity guarantee; knowledge
  guidance improves quality but not truth. Matches design phrase "a hint that
  never passed ARTEX cannot reach the report".
- **Alternatives**: both mandatory (a broken knowledge plug-in would block all
  reports); neither mandatory (verified-only rule would vanish).

## 3. Verification evidence standard

- **Decision**: ARTEX must reproduce a finding (scripted re-execution) before it
  is recorded as verified; otherwise it becomes `cannot confirm`.
- **Rationale**: reproduces the design's retest semantics (`Still reproducible /
  Fixed / Cannot confirm`) and makes SC-003 testable without trusting scanner
  output.
- **Alternatives**: evidence review only (fast but not reproducible); scanner
  confidence (not verification at all).

## 4. Partial verification outcome

- **Decision**: publish a report containing only verified findings plus an
  appendix count of excluded hints; details of unverified findings are not
  published.
- **Rationale**: keeps "verified only" true while telling the operator that
  coverage was reduced. Fail-closed with no report is reserved for verification
  that cannot run (FR-012).
- **Alternatives**: publish unverified details (risks false positives and leaks);
  fail whole run on one unconfirmed finding (destroys useful verified output).

## 5. Where verified state lives

- **Decision**: keep using the existing per-slug `verified/` repository in
  `packages/store`; ARTEX is the only writer, as today's `verify` route already
  enforces.
- **Rationale**: no schema migration; report builder already reads `verified/` +
  `drafts/`.
- **Alternatives**: separate database (new dependency, out of pilot scope);
  writing verified flags onto hints (weakens the single-writer guarantee).

## 6. Error handling shape

- **Decision**: adapters return `Result` errors using an extended taxonomy, and
  the route maps them to `failRun` + audit. No adapter throws through to Express.
- **Rationale**: matches existing `errors.ts` and every other route; keeps stable
  audited reasons for denials.
- **Alternatives**: HTTP status passthrough (leaks upstream detail); generic 500
  (loses the auditable reason).

## 7. Assistant application scope

- **Decision**: do not modify the Penetration Testing Dify app; only its gateway
  config switches to live mode. Results reach the user through the existing
  authenticated routes.
- **Rationale**: design says the assistant is bypassable UX; server re-checks
  everything. Changing the chatflow would add surface without enforcement value.
- **Alternatives**: chatflow tools calling packages directly (bypasses guardrails
  and duplicates orchestration).

## 8. Readiness ownership

- **Decision**: keep `packages/install` as the only producer of readiness; add
  per-role checks for Cybermes allowlist and ARTEX verification capability to the
  existing probes.
- **Rationale**: one verdict file consumed by both apps; no second source of truth.
- **Alternatives**: orchestrator probes at request time (adds latency and makes
  live gating racy).

## 9. Test doubles

- **Decision**: reuse `tests/fixtures/fake-artex.ts`, `fake-cybermes.mjs` and the
  fakes in `packages/services/src/fakes.ts`; add fixtures only for failure modes
  that do not exist yet (reproduction failure, malformed payload).
- **Rationale**: no network in CI; deterministic errors; matches existing test
  layout.
- **Alternatives**: live ARTEX in CI (unavailable, slow, stateful); new mock
  framework (unnecessary dependency).

## 10. Regression surface

- **Decision**: treat `strix-cli.ts`, gateway routes, and report rendering as
  untouched; verify by existing suites and add only role-specific cases.
- **Rationale**: feature is enablement + enforcement, not redesign.
- **Alternatives**: refactor adapters first (risks the working CLI path for no
  requirement).
