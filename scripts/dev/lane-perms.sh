#!/usr/bin/env bash
# Optional pilot hardening: gives each assessment lane its own service group/owner.
# Run with sudo. DRY_RUN=0 applies changes.
set -euo pipefail
DATA_ROOT="${DATA_ROOT:-./data}"
DRY_RUN="${DRY_RUN:-1}"

run() {
  if [ "$DRY_RUN" = "1" ]; then
    echo "would: $*"
  else
    "$@"
  fi
}

declare -A LANES=(
  ["hints/recon"]="pt-strix"
  ["hints/scan"]="pt-strix"
  ["hints/sop"]="pt-cybermes"
  ["verified"]="pt-artex"
  ["phases"]="pt-orchestrator"
  ["audit"]="pt-orchestrator"
)

for group in pt-strix pt-cybermes pt-artex pt-orchestrator; do
  run groupadd -f "$group"
done

for slug_dir in "$DATA_ROOT"/u-*; do
  [ -d "$slug_dir" ] || continue
  for lane in "${!LANES[@]}"; do
    target="$slug_dir/$lane"
    [ -d "$target" ] || continue
    run chgrp -R "${LANES[$lane]}" "$target"
    run chmod -R 0750 "$target"
  done
  run chmod 0700 "$slug_dir/scope" "$slug_dir/approvals"
done

echo "lane permissions prepared (DRY_RUN=$DRY_RUN); run the assessment services under their matching group"
