#!/usr/bin/env bash
set -euo pipefail
OUT="${1:-install/secrets.env}"
umask 077
{
  echo "SESSION_SECRET=$(openssl rand -hex 32)"
  echo "APPROVAL_SIGNING_KEY=$(openssl rand -hex 32)"
  echo "INTERNAL_HMAC_KEY=$(openssl rand -hex 32)"
  echo "ARTEX_RUNNER_TOKEN=$(openssl rand -hex 32)"
} > "$OUT"
echo "wrote rotated secrets to $OUT (mode 600); move them into the host secret store"
echo "rotate or remove $OUT after loading the values"
