#!/usr/bin/env bash
set -euo pipefail
SRC="${CYBERMES_SOURCE:-/kilocode/cybermes}"
PIN="${CYBERMES_PIN:-657b5b2}"
OUT="${CYBERMES_BIN:-$SRC/tools/bin/cybermes-mcp}"
GO_BIN="${GO_BIN:-}"
if [ -z "$GO_BIN" ]; then
  if command -v go >/dev/null 2>&1; then GO_BIN="$(command -v go)";
  elif [ -x "$HOME/.local/go/bin/go" ]; then GO_BIN="$HOME/.local/go/bin/go";
  else echo "Go 1.26+ is required (install to ~/.local/go or set GO_BIN)" >&2; exit 1; fi
fi
"$GO_BIN" version | grep -q "go1\.2[6-9]" || { echo "Go 1.26+ required for Cybermes" >&2; exit 1; }

cd "$SRC"
CURRENT="$(git rev-parse --short HEAD)"
if [ "$CURRENT" != "$PIN" ]; then
  echo "cybermes source is $CURRENT, expected $PIN" >&2
  exit 1
fi
mkdir -p "$(dirname "$OUT")"
"$GO_BIN" build -o "$OUT" ./cmd/cybermes-mcp
"$OUT" --help >/dev/null 2>&1 || true
echo "cybermes-mcp built at $OUT (pin $PIN)"
