#!/usr/bin/env bash
# Enable ARTEX settings required for HTTP goal proof (traffic_capture + agent_traffic_binding).
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ -f install/artex-admin.env ]; then
  set -a
  . install/artex-admin.env
  set +a
fi
URL="${ARTEX_URL:-http://127.0.0.1:8787}"
if [ -z "${ARTEX_TOKEN:-}" ]; then
  echo "ARTEX_TOKEN missing (source install/artex-admin.env)" >&2
  exit 1
fi
curl -fsS -X PUT -H "Authorization: Bearer $ARTEX_TOKEN" -H 'content-type: application/json' \
  -d '{"traffic_capture":true,"agent_traffic_binding":true}' "$URL/api/settings" >/dev/null
echo "ARTEX settings enabled: traffic_capture + agent_traffic_binding"
