#!/usr/bin/env bash
set -euo pipefail
: "${GATEWAY_URL:=http://localhost:3002}"
: "${LAB_TARGET:?set LAB_TARGET to the approved lab target}"

if [ "${LIVE_PACKAGES:-0}" != "1" ]; then
  echo "LIVE_PACKAGES=1 is required for the live acceptance run"
  exit 2
fi
JAR="$(mktemp)"
trap 'rm -f "$JAR"' EXIT
curl -fsS -c "$JAR" "$GATEWAY_URL/auth/login?user=alice&format=json" >/dev/null
HASH="$(curl -fsS -b "$JAR" -H 'content-type: application/json' \
  -d "{\"targets\":[\"$LAB_TARGET\"],\"exclusions\":[],\"assessment_types\":[\"web\"],\"allowed_phases\":[\"recon\",\"scan\"],\"window\":{\"start\":\"$(date -u +%FT%TZ)\",\"end\":\"$(date -u -d '+1 day' +%FT%TZ)\"}}" \
  "$GATEWAY_URL/scopes" | python3 -c 'import json,sys; print(json.load(sys.stdin)["scope"]["scope_hash"])')"
for phase in recon scan verify; do
  curl -fsS -b "$JAR" -H 'content-type: application/json' \
    -d "{\"scope_hash\":\"$HASH\"}" "$GATEWAY_URL/runs/$phase" >/dev/null
done
MANIFEST="$(curl -fsS -b "$JAR" -H 'content-type: application/json' \
  -d "{\"scope_hash\":\"$HASH\"}" "$GATEWAY_URL/reports/build")"
echo "$MANIFEST" | python3 -c 'import json,sys; d=json.load(sys.stdin); assert d["kind"]=="initial"; assert isinstance(d.get("excluded_unverified"), int); assert isinstance(d.get("guidance",{}).get("available"), bool); s=d.get("scanners") or {}; assert s.get("strix",{}).get("status") in ("ran","failed","disabled"); assert s.get("artex",{}).get("status") in ("ran","failed","disabled"); print("report", d["report_id"], "excluded_unverified", d["excluded_unverified"], "scanners", {k:v.get("status") for k,v in s.items()})'
echo "acceptance completed; verify audit with npm run verify:audit -- data/<slug>/audit/audit.jsonl"
