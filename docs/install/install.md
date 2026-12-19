# Install the Live Packages

Pins are examples from `install/manifest.example.json`; replace with the
operator-approved versions/checksums.

## 1. Cybermes

```bash
CYBERMES_SOURCE=/kilocode/cybermes CYBERMES_PIN=657b5b2 scripts/install/install-cybermes.sh
export CYBERMES_MCP_COMMAND=/kilocode/cybermes/tools/bin/cybermes-mcp
```

The Orchestrator spawns it as an MCP child; it is offline and has no port.

## 2. Strix

```bash
STRIX_VERSION=1.8.1 scripts/install/install-strix.sh
export STRIX_COMMAND=strix
export STRIX_LLM="<provider/model>"
export LLM_API_KEY="<key>"
```

Each phase spawns `strix -n`; results are parsed from `strix_runs/<run>/vulnerabilities.json`.

## 3. ARTEX

```bash
ARTEX_REPO=/kilocode/ARTEX ARTEX_IMAGE_TAG=0.7.1 scripts/install/install-artex.sh
```

Then claim the admin at `http://localhost:8787/setup` with the setup token from
`docker compose logs artex`, set the LLM, create the Orchestrator service token,
and export `ARTEX_URL`/`ARTEX_TOKEN`.

## 4. Egress

```bash
sudo EGRESS_MODE=nft LLM_HOST="<llm-host>" scripts/install/apply-egress.sh <scope.json>
```

## 5. Readiness

```bash
cp install/manifest.example.json install/manifest.json   # edit pins first
npm run install:readiness
```

A `blocked` verdict prevents live mode; the command exits non-zero and prints the
specific failing checks.

## 6. Live mode

```bash
export LIVE_PACKAGES=1
npm run dev
```

The Orchestrator refuses to start if readiness is missing or not `ready`, or if a
required secret/package command is absent.

### Roles (feature 003)

- **ARTEX** is mandatory for a report-producing run: without `ARTEX_URL` and
  `ARTEX_TOKEN`, live mode refuses to start with `mandatory role artex`.
- **Cybermes** is advisory: a failing or missing knowledge role does not block a
  run; SOP guidance is skipped and the report records `guidance.available=false`.
- Findings reach the report only after ARTEX reproduces them; unreproduced
  findings stay `cannot confirm` and appear only as `excluded_unverified` count.
- `ARTEX_MAX_HINTS` (default 12, `0` = uncapped) caps the merged candidates sent per verify.
- `ARTEX_SCAN_ENABLED=1` makes ARTEX a second read-only scanner beside Strix; its candidates
  land in `hints/scan-artex/` and merge with Strix by target + endpoint + weakness class.
  `ARTEX_SCAN_MAX_HINTS` caps its per-run candidates; `ARTEX_SCAN_TIMEOUT_MS` (default 15 min) bounds the scan so dead egress degrades to `artex: failed` instead of hanging the phase; `ARTEX_VERIFY_TIMEOUT_MS` (default 30 min) bounds verification and fails the run closed when it is exceeded.
- ARTEX prerequisites for verification to finish: enable `traffic_capture` and
  `agent_traffic_binding` in ARTEX settings (`PUT /api/settings`), and let the control plane
  attach each task proxy to `EGRESS_BRIDGE` (`pt-assess`) — `ArtexClient` does this automatically
  when the orchestrator can use the Docker socket. Run `scripts/install/artex-settings.sh` once
  after a fresh ARTEX install (idempotent) and re-run `npm run install:readiness`; readiness now
  fails the ARTEX `capture` check if either setting is off. One scan approval covers both scanners;
  each invocation is audited (`scan.start:strix`, `scan.start:artex`, `scan.merge`).
- Reports add `scanners` coverage (`ran | failed | disabled`, candidates, confirmed) and every
  finding carries `verification_mode` (`independent` or `self-verified`).
- Enable or disable roles with the keys above plus the documented restart. No
  source edits and no UI toggle. Full validation: `specs/003-cybermes-artex-roles/quickstart.md`.
