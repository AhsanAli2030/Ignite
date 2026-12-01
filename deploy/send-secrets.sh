#!/usr/bin/env bash
# Run on YOUR computer, in your own terminal: writes deploy/studio.env on the server from this project's local values.
#
#   bash deploy/send-secrets.sh ubuntu@<server-ip> <ssh-key.pem>
#
# From studio/api/.env it takes the E2B key, the Google sign-in client, the admin emails, the stock-photo key and the
# model and build settings. It asks for the Claude API key (typing hidden), checks that key with a free "list models"
# request, and only then sends everything over SSH into a file only your server user can read. It prints no secret,
# and keeps the Claude key in no file on this computer.
set -euo pipefail

[[ $# -eq 2 ]] || { echo "usage: bash deploy/send-secrets.sh ubuntu@<server-ip> <ssh-key.pem>" >&2; exit 2; }
HOST="$1"
SSH_KEY="$2"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOCAL="${STUDIO_LOCAL_ENV:-$REPO/studio/api/.env}"
MODELS_URL="${ANTHROPIC_MODELS_URL:-https://api.anthropic.com/v1/models?limit=1000}"
SSH_BIN="${STUDIO_SSH_BIN:-ssh}"
die() { echo "$*" >&2; exit 1; }
[[ -f "$LOCAL" ]] || die "$LOCAL is missing"
[[ -f "$SSH_KEY" ]] || die "no SSH key at $SSH_KEY"

# the last KEY=value line of the local env file, without surrounding quotes
val() { sed -n "s/^$1=//p" "$LOCAL" | tail -1 | tr -d '\r' | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"; }

NAMES=(E2B_API_KEY GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET STUDIO_ADMIN_EMAILS)
for n in "${NAMES[@]}"; do [[ -n "$(val "$n")" ]] || die "$n is not set in $LOCAL"; done
for n in PIXABAY_API_KEY PEXELS_API_KEY STUDIO_KIT_BLOCKS STUDIO_LIVE STUDIO_QUALITY $(sed -nE 's/^(STUDIO_(MODEL|EFFORT)_[A-Z]+)=.*/\1/p' "$LOCAL" | sort -u); do
  if [[ -n "$(val "$n")" ]]; then NAMES+=("$n"); fi
done

printf 'Claude API key (typing is hidden), then Enter: ' >&2
IFS= read -rs CLAUDE_KEY || die "no key read"
echo >&2
CLAUDE_KEY="$(printf '%s' "$CLAUDE_KEY" | tr -d '[:space:]')"
[[ "$CLAUDE_KEY" == sk-ant-* ]] || die "that does not look like a Claude key (it should start with sk-ant-)"

echo "Checking the Claude key..." >&2
reply="$(mktemp)"
trap 'rm -f "$reply"' EXIT
# the key goes to curl on its input, never on its command line (which other programs could see)
code="$(printf 'x-api-key: %s\n' "$CLAUDE_KEY" | curl -sS --max-time 30 -o "$reply" -w '%{http_code}' -H @- -H 'anthropic-version: 2023-06-01' "$MODELS_URL")" \
  || die "could not reach the Claude API"
if [[ "$code" != 200 ]]; then
  die "the Claude API refused the key (HTTP $code): $(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("error",{}).get("message",""))' "$reply" 2>/dev/null || true)
Nothing was sent to the server."
fi
wanted="$(for n in "${NAMES[@]}"; do if [[ "$n" == STUDIO_MODEL_* ]]; then val "$n"; fi; done | sort -u)"
missing="$(WANTED="$wanted" python3 - "$reply" <<'PY'
import json, os, sys
ids = [m.get('id', '') for m in json.load(open(sys.argv[1])).get('data', [])]
# a setting may name a model exactly, or without its date suffix
print(' '.join(w for w in os.environ['WANTED'].split() if w.startswith('claude-') and not any(i == w or i.startswith(w + '-') for i in ids)))
PY
)"
if [[ -n "$missing" && "${STUDIO_SKIP_MODEL_CHECK:-}" != 1 ]]; then
  die "the key works, but these models of yours are not in its list: $missing
Nothing was sent. (To send anyway: STUDIO_SKIP_MODEL_CHECK=1)"
fi
echo "The key works, and your models are listed." >&2

# the server's deploy.sh reads this file as shell: values are single-quoted, so none may hold a quote
file() {
  printf 'DOMAIN=\n'
  printf "ANTHROPIC_API_KEY='%s'\n" "$CLAUDE_KEY"
  local n v
  for n in "${NAMES[@]}"; do
    v="$(val "$n")"
    [[ "$v" != *"'"* ]] || die "the value of $n holds a quote character"
    printf "%s='%s'\n" "$n" "$v"
  done
}
content="$(file)"
printf '%s\n' "$content" | "$SSH_BIN" -i "$SSH_KEY" "$HOST" \
  'umask 077; cd ~/studio/deploy || exit 1; cat > studio.env.tmp && mv studio.env.tmp studio.env && chmod 600 studio.env && echo "Written on the server: ~/studio/deploy/studio.env (owner only). Names:" && sed -n "s/=.*//p" studio.env | tr "\n" " " && echo'
