#!/usr/bin/env bash
set -euo pipefail
BASE="${GATEWAY_URL:-http://localhost:3002}"

submit_scope() {
  local user="$1" target="$2"
  local jar
  jar="$(mktemp)"
  curl -fsS -c "$jar" "$BASE/auth/login?user=$user&format=json" >/dev/null
  curl -fsS -b "$jar" -H 'content-type: application/json' -d "{
    \"targets\": [\"$target\"],
    \"exclusions\": [],
    \"assessment_types\": [\"web\"],
    \"allowed_phases\": [\"recon\", \"scan\"],
    \"window\": {
      \"start\": \"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",
      \"end\": \"$(date -u -d '+1 day' +%Y-%m-%dT%H:%M:%SZ)\"
    }
  }" "$BASE/scopes" >/dev/null
  rm -f "$jar"
  echo "provisioned $user with target $target"
}

submit_scope alice "example.test"
submit_scope bob "example.test"
