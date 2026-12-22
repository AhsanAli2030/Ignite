#!/usr/bin/env bash
# Start Studio's API on Railway. Railway mounts a volume as root, so this starts as root, gives the volume to the
# `studio` user, links the project folders into the repo (where every tool reads them), brings the database schema up
# to date, and runs the API as `studio` (Chromium will not start as root).
set -euo pipefail

SHARED="${STUDIO_SHARED:-/data}"
if [[ "$(id -u)" == 0 ]]; then
  mkdir -p "$SHARED"
  chown studio:studio "$SHARED"
  exec setpriv --reuid studio --regid studio --init-groups env HOME=/home/studio "$0" "$@"
fi

for d in specs site-specs gen-projects gen-sites studio-data; do
  mkdir -p "$SHARED/$d"
  if [[ ! -L "/app/$d" ]]; then
    rm -rf "/app/$d"
    ln -s "$SHARED/$d" "/app/$d"
  fi
done

if [[ -z "${STUDIO_CHROME:-}" ]]; then
  STUDIO_CHROME="$(ls -d "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | sort | tail -1 || true)"
  export STUDIO_CHROME
fi
export STUDIO_WORKER_ID="${STUDIO_WORKER_ID:-$(hostname)-$$}"

cd /app/studio/api
# the schema: additive changes only (a change that would lose data stops the start, to be looked at by a person)
bun run prisma:push
exec node dist/api/src/main
