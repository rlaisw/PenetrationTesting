#!/usr/bin/env bash
set -euo pipefail
REPO="${ARTEX_REPO:-/kilocode/ARTEX}"
PURGE=0
if [ "${1:-}" = "--purge-volumes" ]; then
  read -r -p "Delete ARTEX volumes and package data? Type PURGE: " answer
  [ "$answer" = "PURGE" ] || { echo "purge refused"; exit 1; }
  PURGE=1
fi

cd "$REPO"
if [ -f docker-compose.ghcr.yml ]; then
  if [ "$PURGE" = "1" ]; then
    docker compose -f docker-compose.ghcr.yml down -v
  else
    docker compose -f docker-compose.ghcr.yml down
  fi
else
  if [ "$PURGE" = "1" ]; then
    docker compose down -v
  else
    docker compose down
  fi
fi
mkdir -p install
cat > install/readiness.json <<JSON
{
  "report_id": "00000000-0000-4000-8000-000000000000",
  "generated_at": "$(date -u +%FT%TZ)",
  "verdict": "blocked",
  "checks": [],
  "blocking_reasons": ["rollback: live packages stopped; rerun readiness before live mode"]
}
JSON
echo "rollback complete; volumes $([ "$PURGE" = "1" ] && echo removed || echo preserved); live mode blocked until readiness is re-run"
