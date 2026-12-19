# Quickstart Validation — Dual Scanner (Strix and ARTEX)

Proves the feature on the pilot host: two scanners discover, candidates merge, ARTEX verifies, the
report is verified-only with provenance and per-source coverage.

## Prerequisites

- Repo ready (`npm ci`, `npm run build:contracts`).
- Strix 1.8.1 with LLM key in `install/llm.env`.
- ARTEX healthy on `127.0.0.1:8787` with admin token; LLM profile configured.
- Lab target running on `pt-assess` (`172.27.0.11`).
- `config/.env` from `config/.env.example`.

## 1. Enable both scanners

```bash
export LIVE_PACKAGES=1
export ARTEX_URL=http://127.0.0.1:8787
export ARTEX_TOKEN=<from install/artex-admin.env>
export ARTEX_SCAN_ENABLED=1
export ARTEX_SCAN_MAX_HINTS=6
export ARTEX_MAX_HINTS=6
export STRIX_COMMAND=strix
export STRIX_SCAN_MODE=quick
export STRIX_MAX_TURNS=20
```

## 1b. Enable ARTEX verification settings

```bash
scripts/install/artex-settings.sh   # traffic_capture + agent_traffic_binding
```

Without these, ARTEX's `prove_goal` refuses HTTP goals and verify tasks never finish.

## 2. Readiness

```bash
npm run install:readiness           # verdict "ready"
```

Negative: unset `ARTEX_SCAN_ENABLED` → one scanner runs, report shows `artex: disabled`.

## 3. Start

```bash
npm run dev    # orchestrator logs the role/status table; live gate must pass
```

## 4. One approved run

```bash
LAB_TARGET=172.27.0.11 LIVE_PACKAGES=1 scripts/install/acceptance.sh
```

Expected:
- `hints/scan/` (Strix) and `hints/scan-artex/` (ARTEX) both populated when enabled;
- audit contains `scan.start:strix`, `scan.start:artex`, `scan.merge`, `phase.start:verify`;
- report manifest has `excluded_unverified`, `guidance`, and `scanners` with per-source counts;
- every published finding has `verification_mode` (`independent` or `self-verified`);
- no unverified candidate details appear in the report.

## 5. Degradation checks

- Stop ARTEX → verify fails closed: no report, no new `verified/` entries.
- Break ARTEX scan only (bad `ARTEX_SCAN_MAX_HINTS`/token) → run completes with
  `scanners.artex = failed`, Strix candidates verified.
- Disable ARTEX scan → `scanners.artex = disabled`, Strix path unchanged.
- Out-of-scope candidate from a fake adapter → rejected and audited, run continues.

## 6. Automated suites

```bash
npm run test            # unit + contract + integration + perf
npm run test:e2e        # Playwright journeys (apps running)
npm run verify:audit -- data/<slug>/audit/audit.jsonl
```

Case-level expectations: `test-plan.md`.
