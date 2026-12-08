#!/usr/bin/env bash
# Build and (re)start Studio on the server. Run after deploy/setup-server.sh, and again after every `git pull`:
#
#   bash deploy/deploy.sh
#
# It writes the env files from deploy/studio.env, installs dependencies, updates the database schema,
# builds Studio's web + API and restarts both services. Running builds are stopped by the restart, so
# deploy when no one is building (Studio > Settings shows running builds).
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"
export PATH="$HOME/.bun/bin:/usr/local/bin:$PATH"

[[ -f deploy/studio.env ]] || { echo "deploy/studio.env is missing: cp deploy/studio.env.example deploy/studio.env and fill it in" >&2; exit 1; }
[[ -f deploy/.mysql.env ]] || { echo "deploy/.mysql.env is missing: run deploy/setup-server.sh first" >&2; exit 1; }
set -a
# shellcheck disable=SC1091
source deploy/studio.env
# shellcheck disable=SC1091
source deploy/.mysql.env
set +a

# No DOMAIN in deploy/studio.env: the address setup-server.sh chose (<ip>.sslip.io when there is no domain).
if [[ -z "${DOMAIN:-}" && -f deploy/.domain ]]; then DOMAIN="$(cat deploy/.domain)"; fi
for k in DOMAIN GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET; do
  [[ -n "${!k:-}" && "${!k}" != "example.com" ]] || { echo "deploy/studio.env: $k is not set" >&2; exit 1; }
done
[[ -n "${ANTHROPIC_API_KEY:-}" || -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ]] || { echo "deploy/studio.env: set ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN" >&2; exit 1; }

STUDIO_URL="https://studio.$DOMAIN"
API_URL="https://api.$DOMAIN"
DB="mysql://root:$MYSQL_ROOT_PASSWORD@127.0.0.1:3306"
CHROME="$(cat deploy/.chrome-path 2>/dev/null || true)"

free_gb="$(df -Pk "$REPO" | awk 'NR==2 {print int($4/1048576)}')"
(( free_gb >= 3 )) || { echo "only ${free_gb} GB of disk is free (at least 3 GB needed to build); nothing was changed" >&2; exit 1; }

# KEY=value in a dotenv file: replaced when present, appended when not (values are written as given).
set_env() {
  local file="$1" key="$2" value="$3"
  touch "$file"
  python3 - "$file" "$key" "$value" <<'PY'
import re, sys
path, key, value = sys.argv[1:4]
text = open(path).read()
line = f'{key}={value}'
pattern = re.compile(rf'^{re.escape(key)}=.*$', re.M)
text = pattern.sub(lambda _: line, text, count=1) if pattern.search(text) else (text.rstrip('\n') + '\n' + line + '\n')
open(path, 'w').write(text)
PY
}
# A secret that stays the same across deploys (made once).
keep_secret() {
  local file="$1" key="$2"
  if ! grep -qE "^$key=.{32,}" "$file" 2>/dev/null; then set_env "$file" "$key" "$(openssl rand -hex 32)"; fi
}

echo "==> Env files"
API_ENV=studio/api/.env
[[ -f $API_ENV ]] || cp studio/api/.env.example $API_ENV
set_env $API_ENV DATABASE_URL "\"$DB/studio_db\""
set_env $API_ENV PORT 3201
keep_secret $API_ENV JWT_ACCESS_SECRET
keep_secret $API_ENV JWT_REFRESH_SECRET
set_env $API_ENV COOKIE_SECURE '"true"'
set_env $API_ENV STUDIO_WEB_URL "$STUDIO_URL"
set_env $API_ENV STUDIO_PREVIEW_URL "https://p{port}.$DOMAIN"
# Claude: an API key (pay per use), else a subscription's long-lived token (`claude setup-token`)
if [[ -n "${ANTHROPIC_API_KEY:-}" ]]; then
  set_env $API_ENV STUDIO_CLAUDE_AUTH api-key
  set_env $API_ENV ANTHROPIC_API_KEY "$ANTHROPIC_API_KEY"
else
  set_env $API_ENV STUDIO_CLAUDE_AUTH subscription
  set_env $API_ENV CLAUDE_CODE_OAUTH_TOKEN "$CLAUDE_CODE_OAUTH_TOKEN"
fi
# Builds in E2B sandboxes (docs/studio-e2b-guide.md): this server runs no builder; finished apps run in browsers
# Where builds run: on this server unless deploy/studio.env says STUDIO_RUNNER=e2b. (2026-12-01: E2B previews are opened at
# <port>-<sandbox>.e2b.app, and e2b.app is a public suffix, so an app's website and its API there are two sites and browsers drop its
# sign-in cookies: until they are routed through this server's own address, builds stay here.)
if [[ -n "${E2B_API_KEY:-}" ]]; then
  set_env $API_ENV STUDIO_RUNNER "${STUDIO_RUNNER:-local}"
  set_env $API_ENV E2B_API_KEY "$E2B_API_KEY"
  set_env $API_ENV STUDIO_E2B_TEMPLATE "${STUDIO_E2B_TEMPLATE:-studio-builder}"
  set_env $API_ENV MODCTL_DB pglite
fi
set_env $API_ENV GOOGLE_CLIENT_ID "$GOOGLE_CLIENT_ID"
set_env $API_ENV GOOGLE_CLIENT_SECRET "$GOOGLE_CLIENT_SECRET"
set_env $API_ENV GOOGLE_REDIRECT_URI "$API_URL/apis/v1/auth/google/callback"
set_env $API_ENV STUDIO_ADMIN_EMAILS "${STUDIO_ADMIN_EMAILS:-}"
# writers at once: mostly waiting on Claude, so more than the cores (each about 200 MB)
set_env $API_ENV STUDIO_WRITERS "${STUDIO_WRITERS:-10}"
# a website's sections: every one written at once, none queued (Ahsan, 2026-12-04); about 180 MB a writer while it runs
set_env $API_ENV STUDIO_SITE_WRITERS "${STUDIO_SITE_WRITERS:-64}"
# which model and effort each part of Studio runs on, and the build switches, when deploy/studio.env sets them
for k in $(compgen -v | grep -E '^STUDIO_(MODEL|EFFORT)_[A-Z]+$' || true) STUDIO_KIT_BLOCKS STUDIO_LIVE STUDIO_QUALITY; do
  [[ -n "${!k:-}" ]] && set_env $API_ENV "$k" "${!k}"
done
[[ -n "${PIXABAY_API_KEY:-}" ]] && set_env $API_ENV PIXABAY_API_KEY "$PIXABAY_API_KEY"
[[ -n "${PEXELS_API_KEY:-}" ]] && set_env $API_ENV PEXELS_API_KEY "$PEXELS_API_KEY"
[[ -n "$CHROME" ]] && set_env $API_ENV STUDIO_CHROME "$CHROME"
# an app nobody opened for this many days is packed down to its database, settings and spec (made again when opened)
set_env $API_ENV STUDIO_KEEP_APP_DAYS "${STUDIO_KEEP_APP_DAYS:-3}"
chmod 600 $API_ENV

WEB_ENV=studio/web/.env.local
[[ -f $WEB_ENV ]] || cp studio/web/.env.example $WEB_ENV
set_env $WEB_ENV NEXT_PUBLIC_API_URL "$API_URL"
# builds in sandboxes: Studio's pages are cross-origin isolated, so the App tab runs the finished app in the browser (studio/web/next.config.ts)
if [[ "${STUDIO_RUNNER:-}" == e2b ]]; then set_env $WEB_ENV STUDIO_ISOLATED 1; else set_env $WEB_ENV STUDIO_ISOLATED 0; fi

# Generated apps take their database server and login from apps/api/.env (tools/modctl/src/commands/project.ts).
APPS_ENV=apps/api/.env
[[ -f $APPS_ENV ]] || cp apps/api/.env.example $APPS_ENV
set_env $APPS_ENV DATABASE_URL "\"$DB/app_db\""
chmod 600 $APPS_ENV

echo "==> Dependencies (Studio and its tools only)"
bun install --filter './studio/*' --filter './tools/*'

echo "==> Database schema (studio_db)"
bun --cwd studio/api prisma:push

echo "==> Build"
bun run build:studio

# Builds in E2B sandboxes: the sandbox template is made from this very checkout, so it runs the same builders and
# generator as this server (unchanged layers are reused: about a minute when code changed, seconds when not)
if [[ -n "${E2B_API_KEY:-}" ]]; then
  echo "==> E2B sandbox template"
  bun run e2b:template
fi

# the package download cache (installed packages are hard links or copies of their own: nothing installed changes)
bun pm cache rm >/dev/null 2>&1 || true

echo "==> Restart"
sudo systemctl restart studio-api studio-web
sudo systemctl reload caddy 2>/dev/null || sudo systemctl restart caddy

echo "==> Waiting for Studio"
for _ in $(seq 1 90); do
  if curl -fsS http://127.0.0.1:3201/apis/v1/health >/dev/null 2>&1 && curl -fsS -o /dev/null http://127.0.0.1:3200/login 2>/dev/null; then
    echo "Studio is up: $STUDIO_URL"
    exit 0
  fi
  sleep 2
done
echo "Studio did not answer in 3 minutes. Logs: journalctl -u studio-api -u studio-web -n 100" >&2
exit 1
