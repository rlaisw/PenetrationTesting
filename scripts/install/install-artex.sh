#!/usr/bin/env bash
set -euo pipefail
REPO="${ARTEX_REPO:-/kilocode/ARTEX}"
TAG="${ARTEX_IMAGE_TAG:-0.7.1}"

cd "$REPO"
if [ ! -f docker-compose.ghcr.yml ]; then
  echo "docker-compose.ghcr.yml not found in $REPO" >&2
  exit 1
fi
if [ ! -f .env ]; then
  cp .env.example .env
  chmod 600 .env
  echo "created .env; set POSTGRES_PASSWORD and ARTEX_RUNNER_TOKEN before continuing" >&2
  exit 1
fi
export ARTEX_IMAGE_TAG="$TAG"
docker compose -f docker-compose.ghcr.yml --profile build-only pull
docker compose -f docker-compose.ghcr.yml up -d
for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:8787/api/health >/dev/null 2>&1; then
    echo "ARTEX $TAG healthy on 127.0.0.1:8787"
    exit 0
  fi
  sleep 1
done
echo "ARTEX did not become healthy; check docker compose logs" >&2
exit 1
