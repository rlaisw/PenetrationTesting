#!/usr/bin/env bash
set -euo pipefail

# Fleet remote-client MCP/bridge health check wrapper (2026-12-08).
# Usage (from anywhere):
#   scripts/client-health.sh              # all enabled clients
#   scripts/client-health.sh --all --deep # + PowerShell tool-call probe
#   scripts/client-health.sh --client a301-11120
# All arguments pass through to scripts/client_health_check.py.

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec "$REPO/.venv/bin/python" "$REPO/scripts/client_health_check.py" \
    "${@:---all}"
