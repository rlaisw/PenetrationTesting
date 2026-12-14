#!/usr/bin/env bash
set -euo pipefail
DATA_ROOT="${DATA_ROOT:-./data}"
BACKUP="$(mktemp -d)"

echo "backing up audit logs to $BACKUP"
find "$DATA_ROOT" -name audit.jsonl -print0 | while IFS= read -r -d '' file; do
  dest="$BACKUP/$(echo "$file" | tr '/' '_')"
  cp "$file" "$dest"
done

echo "verifying every audit chain"
find "$DATA_ROOT" -name audit.jsonl -print0 | while IFS= read -r -d '' file; do
  npm run --silent verify:audit -- "$file"
done

echo "restoring the backups (idempotent)"
find "$DATA_ROOT" -name audit.jsonl -print0 | while IFS= read -r -d '' file; do
  dest="$BACKUP/$(echo "$file" | tr '/' '_')"
  cp "$dest" "$file"
done

echo "revocation drill: edit config/revoked-users.json, restart the gateway, then confirm 403 on every route"
rm -rf "$BACKUP"
