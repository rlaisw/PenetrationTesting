# Quickstart: Install Assessment Packages

**Feature**: `specs/002-install-assessment-packages`
**Date**: 2026-12-15

Validation guide for the live stack. Pins are examples from research; the operator
supplies the approved versions/checksums in the installation manifest.

## Prerequisites

- Node 22, Go 1.23+, Python 3.11+ with pipx, Docker Engine + Compose v2 + buildx.
- Root (or nftables capability) for egress rules.
- ARTEX repo checkout (or GHCR only), Strix PyPI package, Cybermes source.
- Secrets: Entra values, session/approval/HMAC keys, Strix LLM key, ARTEX service
  token, Postgres password.
- A local deliberately vulnerable lab target included in the approved scope.

## 1. Cybermes (MCP child)

```bash
cd /kilocode/cybermes            # pinned commit
go build -o tools/bin/cybermes-mcp ./cmd/cybermes-mcp
export CYBERMES_MCP_COMMAND="$PWD/tools/bin/cybermes-mcp"
```

Expected: readiness handshake lists allowlisted knowledge tools; no port; offline.

## 2. Strix (CLI + sandbox)

```bash
pipx install strix-agent==1.8.1
export STRIX_LLM="<provider/model>"
export LLM_API_KEY="<key>"
strix --version
```

Expected: version equals the pin; first run pulls the sandbox image.

## 3. ARTEX (pinned GHCR compose)

```bash
cd /kilocode/ARTEX
cp .env.example .env             # set POSTGRES_PASSWORD, ARTEX_RUNNER_TOKEN,
                                 # ARTEX_IMAGE_TAG=0.7.1 (or approved digest)
docker compose -f docker-compose.ghcr.yml --profile build-only pull
docker compose -f docker-compose.ghcr.yml up -d
docker compose -f docker-compose.ghcr.yml logs artex | grep "Setup token"
```

Claim the admin at `http://localhost:8787/setup`, set the LLM, create the
Orchestrator service token, and keep turbo OFF.

Expected: `curl 127.0.0.1:8787/api/health` → `{"ok":true}`; only loopback listeners.

## 4. Egress

```bash
sudo EGRESS_MODE=nft scripts/install/apply-egress.sh --scope <scope.json>
```

Expected: rules allow only resolved scope addresses for assessment traffic and the
configured LLM host; wildcard targets are refused.

## 5. Readiness

```bash
npm run install:readiness -- --manifest install/manifest.json
```

Expected: every check `pass`, verdict `ready`; otherwise the reason is specific and
live mode stays blocked.

## 6. Acceptance run

1. Submit the lab target scope in the browser and start recon → scan → verify.
2. Confirm Strix hints in `hints/recon|scan`, ARTEX verified findings in
   `verified/`, and the report contains verified findings only.
3. `npm run verify:audit -- data/<slug>/audit/audit.jsonl` → OK.
4. From another host, scan ARTEX ports → none reachable.
5. Request a retest → new `retest-<ts>-<seq>` report, original unchanged.

## 7. Rollback

```bash
scripts/install/rollback.sh              # stop/remove, keep volumes
scripts/install/rollback.sh --purge-volumes   # explicit data deletion
```

Expected: no package listeners remain; volumes/audit/reports preserved by default;
readiness reports live mode unavailable.

## Troubleshooting

- `setup token` missing: check `docker compose logs artex`.
- Strix sandbox `No such image`: pre-pull/build worker and egress images.
- MCP handshake fails: check `CYBERMES_MCP_COMMAND` path and version.
- Readiness blocked on ARTEX: verify service token and company mapping.
- Egress blocks a valid target: confirm resolved IPs and approved CIDRs.
