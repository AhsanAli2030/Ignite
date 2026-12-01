#!/usr/bin/env bash
# Start Studio in the container. The project folders live on the shared EFS volume (/mnt/studio), linked into the repo
# where every tool reads them, so the generator, the builders and the API need no other configuration.
set -euo pipefail

SHARED="${STUDIO_SHARED:-/mnt/studio}"
if [[ -d "$SHARED" ]]; then
  for d in specs site-specs gen-projects gen-sites studio-data; do
    mkdir -p "$SHARED/$d"
    if [[ ! -L "/app/$d" ]]; then
      rm -rf "/app/$d"
      ln -s "$SHARED/$d" "/app/$d"
    fi
  done
fi

# Chromium for the build checks (screenshots, crawls): the one Playwright installed
if [[ -z "${STUDIO_CHROME:-}" ]]; then
  STUDIO_CHROME="$(ls -d "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | sort | tail -1 || true)"
  export STUDIO_CHROME
fi

# a worker's name, so a job it holds is known to be its own (and failed only when it stops beating)
export STUDIO_WORKER_ID="${STUDIO_WORKER_ID:-$(hostname)-$$}"

cd /app/studio/api
exec node dist/api/src/main
