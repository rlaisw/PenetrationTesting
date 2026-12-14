#!/usr/bin/env bash
set -euo pipefail
ROOT="${DATA_ROOT:-./data}"
mkdir -p "$ROOT/_system"
chmod 0750 "$ROOT" "$ROOT/_system" 2>/dev/null || true
touch "$ROOT/_system/audit.jsonl"
chmod 0640 "$ROOT/_system/audit.jsonl" 2>/dev/null || true
echo "data root ready at $ROOT"
