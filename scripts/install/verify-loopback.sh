#!/usr/bin/env bash
set -euo pipefail
BAD="$(ss -ltn | awk '{print $4}' | grep -E ':(8787|8788)$' | grep -vE '^127\.0\.0\.1:' || true)"
if [ -n "$BAD" ]; then
  echo "ARTEX is not loopback-only:" >&2
  echo "$BAD" >&2
  exit 1
fi
echo "loopback check OK: :8787/:8788 bind 127.0.0.1 only"
