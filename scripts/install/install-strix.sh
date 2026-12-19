#!/usr/bin/env bash
set -euo pipefail
VERSION="${STRIX_VERSION:-1.8.1}"
COMMIT="${STRIX_COMMIT:-394a652}"
SPEC="git+https://github.com/usestrix/strix.git@$COMMIT"

if [ -x "$HOME/.local/go/bin/go" ]; then
  export PATH="$HOME/.local/go/bin:$PATH"
fi
if command -v go >/dev/null 2>&1; then
  GO_VERSION="$(go version | awk '{print $3}')"
  echo "using $GO_VERSION for the Strix TUI sidecar"
fi

if ! command -v pipx >/dev/null 2>&1; then
  echo "pipx is required (python3 -m pip install --user pipx)" >&2
  exit 1
fi
INSTALLED="$(pipx runpip strix-agent show strix-agent 2>/dev/null | awk '/^Version:/{print $2}' || true)"
if [ "$INSTALLED" = "$VERSION" ]; then
  echo "strix-agent $VERSION already installed"
else
  pipx install --force "$SPEC"
fi
strix --version
echo "strix-agent $VERSION ready from $SPEC; sandbox image is pulled on the first run"
