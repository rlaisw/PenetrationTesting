# Quickstart Validation — Enable Cybermes and ARTEX Roles

Proves the feature end-to-end on the existing pilot host. No source edits; only
configuration, restart, readiness, and one approved lab run.

## Prerequisites

- Repo checked out, `npm ci`, `npm run build:contracts` done.
- Cybermes binary present (`/kilocode/cybermes/tools/bin/cybermes-mcp`).
- Strix installed (`strix --version` → 1.8.1) with LLM key in `install/llm.env`.
- ARTEX healthy on `127.0.0.1:8787/8788` with admin token in `install/artex-admin.env`.
- Lab targets running from `tests/fixtures/lab-target.compose.yml` on `pt-assess`.

## 1. Enable the roles

Create `config/.env` from `config/.env.example` and set (values stay local):

```bash
NODE_ENV=development
AUTH_MODE=fake
DATA_ROOT=./data
LIVE_PACKAGES=1
DIFY_MODE=live
DIFY_API_KEY=<from Dify app>
CYBERMES_MCP_COMMAND=/kilocode/cybermes/tools/bin/cybermes-mcp
STRIX_COMMAND=strix
STRIX_SCAN_MODE=quick
STRIX_MAX_TURNS=40
EGRESS_MODE=off            # keep off for the loopback lab unless nft is configured
ARTEX_URL=http://127.0.0.1:8787
ARTEX_TOKEN=<from install/artex-admin.env>
ARTEX_MAX_HINTS=12         # scan-first cap on hints sent to verification (0 = uncapped)
EGRESS_BRIDGE=pt-assess
```

Strix LLM values come from `install/llm.env` (`STRIX_LLM`, `LLM_API_KEY`). Scanner
hints are normalized to their host (URL / host:port forms) before scope checks.

## 2. Prove readiness gates live mode

```bash
npm run install:readiness           # expect verdict "ready"
cat install/readiness.json | jq '.verdict, [.checks[] | select(.status=="fail")]'
```

Negative: unset `ARTEX_TOKEN` (or stop ARTEX) and re-run; readiness must fail the
ARTEX role and `npm run dev` with `LIVE_PACKAGES=1` must refuse to start.

## 3. Start and prove roles are active

```bash
npm run dev
curl -s localhost:3002/health          # {"ok":true}
curl -s localhost:3001/health          # {"ok":true}
```

No Cybermes/ARTEX calls happen yet; confirm from startup logs that the live
adapters (not fakes) were selected (`FAKE_ADAPTERS=0`).

## 4. One approved run (DVWA lab target)

```bash
LAB_TARGET=172.27.0.11 LIVE_PACKAGES=1 scripts/install/acceptance.sh
```

Expected:
- scope → approval → recon → scan → verify → report all succeed;
- `data/u-*/verified/` contains findings written only by the verify phase;
- the report contains only `status: verified` findings and
  `excluded_unverified` ≥ 0; no unverified title/endpoint appears;
- `audit.jsonl` has `sop.start` (if Cybermes ran), `phase.start:verify`, and the
  report build, all sharing the run's correlation ID.

## 5. Degradation checks

- Stop ARTEX, run verify → `502`/`504`, no new `verified/` files, no report.
- Point `CYBERMES_MCP_COMMAND` at a missing path, run scan/verify → run continues,
  report shows `guidance.available: false`, audit has `guidance_unavailable`.
- Reject a non-allowlisted Cybermes tool (fixture test) → audit `tool_not_allowed`,
  hints count lower, run continues.

## 6. Restart reproducibility (SC-007)

`docker stop` ARTEX, then restart it and `npm run dev`; readiness returns to
`ready` and a new run behaves identically, with no config edits.

## 7. Automated suites

```bash
npm run test            # unit + contract + integration + perf
npm run test:e2e        # Playwright journeys (apps running)
npm run verify:audit -- data/<slug>/audit/audit.jsonl
```

Case-level expectations: `test-plan.md`.
