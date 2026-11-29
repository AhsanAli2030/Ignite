#!/bin/bash
# Every automated check on one generated app:  [CAMPAIGN_OUT=<dir>] run-all.sh <slug>.  Output under <dir>/test/<slug>/ (default: the 2026-11-27 20-app campaign).
set -u
SLUG=$1; HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../../../../.." && pwd)
R="${CAMPAIGN_OUT:-$ROOT/studio-data/campaign/2026-11-27-20apps}/test/$SLUG"; H="$HERE/app.sh"; mkdir -p "$R"; cd "$ROOT"
# System Chrome (new headless): Playwright's old headless shell misses menus, accordions and tabs that work in Chrome
# (2026-11-29). RUN_ALL_SHELL=1 brings the shell back when another process closes every 'Chrome … --headless'.
if [ -n "${RUN_ALL_SHELL:-}" ]; then
  SHELL_BIN=$(ls -d "$HOME"/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell 2>/dev/null | tail -1)
  [ -n "$SHELL_BIN" ] && export STUDIO_CHROME="$SHELL_BIN"
fi
step() { echo "$(date +%H:%M:%S) $*"; }
step app:check; bun run app:check $SLUG > "$R/app-check.log" 2>&1; echo "  exit $?"
step gen:check; bun run app:gen $SLUG --check > "$R/gen-check.log" 2>&1; echo "  exit $?"
step app:test;  bun run app:test $SLUG --fresh > "$R/app-test.log" 2>&1; echo "  exit $?"; tail -1 "$R/app-test.log"
step start; $H snapshot $SLUG && $H start $SLUG || { step "APP DID NOT START"; exit 1; }
rm -rf "$R/ex"
for P in ${PASSES:-render states auth controls forms actions elements}; do
  step $P; $H restore $SLUG >/dev/null
  (cd tools/modctl && bun test/app/exercise/index.ts $SLUG --pass=$P --out="$R/ex" > "$R/ex-$P.log" 2>&1); echo "  exit $? findings $(grep -c '✗' "$R/ex-$P.log")"
done
$H restore $SLUG >/dev/null
read -r WEB API < <(python3 -c "import json;d=json.load(open('$ROOT/specs/$SLUG/$SLUG.manifest.json'))['app']['dev'];print(d['webPort'],d['apiPort'])")
LOGINS=$(python3 -c "
import json;u=json.load(open('$ROOT/specs/$SLUG/seed/users.json'))['users'];seen=set()
for x in u:
    if x['role'] not in seen: seen.add(x['role']);print('--login=%s:%s'%(x['email'],x['password']),end=' ')")
step crawl-dark; (cd tools/modctl && EDGE_PLAYWRIGHT="$ROOT/studio/builder/node_modules/playwright-core/index.mjs" bun test/app/crawl.ts $SLUG $LOGINS --dark --mobile --shots > "$R/crawl-dark-mobile.log" 2>&1); tail -1 "$R/crawl-dark-mobile.log"
step quality; bun studio/builder/src/app-quality.ts --app $SLUG --web $WEB --api $API --shots "$R/quality-shots" > "$R/quality.log" 2>&1; echo "  exit $?"
$H restore $SLUG >/dev/null; step stop; $H stop $SLUG
step done
