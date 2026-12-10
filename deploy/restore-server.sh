#!/usr/bin/env bash
# Run on YOUR computer: builds a running Studio on a fresh Ubuntu server from a backup made by deploy/backup-server.sh
# (the code from GitHub, the database, the files and every setting), then checks it. docs/studio-move-server.md.
#
#   bash deploy/restore-server.sh ubuntu@<new-ip> <ssh-key.pem> <backup-folder> [options]
#
# Options:
#   --domain example.com   your own domain on Cloudflare (default: none, Studio is at https://studio.<new-ip>.sslip.io)
#   --latest               the branch's newest commit instead of the commit the old server ran
#   --test                 a test copy: no E2B key (it never touches the real sandboxes, builds run on the server itself)
#
# The new server needs Ubuntu 22.04, 24.04 or 26.04, 12 GB of free disk and passwordless sudo for its user
# (deploy/terraform makes one). Only one Studio may use the E2B sandboxes at a time: stop the old server's Studio
# first (sudo systemctl stop studio-api studio-web), unless this is a --test copy.
set -euo pipefail

usage() { echo "usage: bash deploy/restore-server.sh ubuntu@<new-ip> <ssh-key.pem> <backup-folder> [--domain example.com] [--latest] [--test]" >&2; exit 2; }
[[ $# -ge 3 ]] || usage
HOST="$1"; KEY="$2"; BACKUP="$3"; shift 3
DOMAIN=""; LATEST=0; TEST=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --latest) LATEST=1; shift ;;
    --test) TEST=1; shift ;;
    *) usage ;;
  esac
done
for f in studio_db.sql.gz studio-data.tar.gz config.tar.gz row-counts.txt; do
  [[ -f "$BACKUP/$f" ]] || { echo "$BACKUP/$f is missing: make the backup with deploy/backup-server.sh" >&2; exit 1; }
done
[[ -f "$KEY" ]] || { echo "no SSH key at $KEY" >&2; exit 1; }
SSH_OPTS=(-i "$KEY" -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o ConnectTimeout=15)
if [[ -n "${STUDIO_SSH_PORT:-}" ]]; then SSH_OPTS+=(-p "$STUDIO_SSH_PORT"); fi
SSH=(ssh "${SSH_OPTS[@]}" "$HOST")
REPO_DIR=studio   # in the server user's home: the systemd units and docs expect ~/studio
step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
remote() { "${SSH[@]}" "$@"; }

step "Checking the backup"
if [[ -f "$BACKUP/SHA256SUMS" ]]; then
  (cd "$BACKUP" && grep -E ' \./(studio_db\.sql\.gz|studio-data\.tar\.gz|config\.tar\.gz|row-counts\.txt)$' SHA256SUMS | shasum -a 256 -c -)
fi
CFG="$(mktemp -d)"; trap 'rm -rf "$CFG"' EXIT
tar -xzf "$BACKUP/config.tar.gz" -C "$CFG"
META="$CFG/tmp/cfgmeta"
REMOTE_URL="$(cat "$META/git-remote")"; BRANCH="$(cat "$META/git-branch")"; COMMIT="$(cat "$META/git-commit")"
OLD_DOMAIN="$(cat "$CFG/deploy/.domain" 2>/dev/null || true)"
DEPLOY_KEY="$(ls "$CFG"/home/*/.ssh/github_studio 2>/dev/null | head -1 || true)"
echo "code: $REMOTE_URL $BRANCH @ ${COMMIT:0:10} (old server: $(cat "$META/os"), Studio was at ${OLD_DOMAIN:-?})"
[[ -n "$DEPLOY_KEY" ]] || echo "no GitHub deploy key in the backup: the server must already be able to clone $REMOTE_URL"

step "Waiting for the server"
for i in $(seq 1 60); do remote true 2>/dev/null && break; (( i == 60 )) && { echo "cannot reach $HOST over SSH" >&2; exit 1; }; sleep 5; done
# a fresh cloud server installs its first updates at boot: wait for them (apt allows one user at a time)
remote 'command -v cloud-init >/dev/null && sudo cloud-init status --wait >/dev/null 2>&1 || true
  for i in $(seq 1 120); do sudo fuser /var/lib/dpkg/lock-frontend /var/lib/apt/lists/lock >/dev/null 2>&1 || break; sleep 5; done
  sudo -n true || { echo "this user has no passwordless sudo" >&2; exit 1; }
  . /etc/os-release; echo "$PRETTY_NAME $(uname -m), $(nproc) cores, $(free -g | awk "/Mem:/ {print \$2}") GB memory, $(df -Pk ~ | awk "NR==2 {print int(\$4/1048576)}") GB free disk"'

step "Code from GitHub"
if [[ -n "$DEPLOY_KEY" ]]; then
  remote 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && umask 077 && cat > ~/.ssh/github_studio' < "$DEPLOY_KEY"
  remote 'chmod 600 ~/.ssh/github_studio; grep -q "IdentityFile ~/.ssh/github_studio" ~/.ssh/config 2>/dev/null || printf "Host github.com\n  IdentityFile ~/.ssh/github_studio\n  IdentitiesOnly yes\n" >> ~/.ssh/config; chmod 600 ~/.ssh/config'
fi
remote "command -v git >/dev/null || { sudo apt-get update -y && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y git; }
  mkdir -p ~/.ssh && chmod 700 ~/.ssh
  ssh-keygen -F github.com >/dev/null 2>&1 || ssh-keyscan -t ed25519,rsa github.com >> ~/.ssh/known_hosts 2>/dev/null
  set -e
  if [ ! -d ~/$REPO_DIR/.git ]; then
    git clone --filter=blob:none --no-checkout --branch '$BRANCH' '$REMOTE_URL' ~/$REPO_DIR
    cd ~/$REPO_DIR && git sparse-checkout set --no-cone '/*' '!/site-research/' && git checkout -q '$BRANCH'
  fi
  cd ~/$REPO_DIR && git fetch -q origin '$BRANCH'
  if [ $LATEST = 1 ]; then git reset -q --hard 'origin/$BRANCH'; else git reset -q --hard '$COMMIT'; fi
  git log --oneline -1"

step "Settings and secrets"
# the env files as they were, with the old address replaced by the new one (deploy.sh then rewrites every address
# it owns); the MySQL password is kept, so the restored database and the settings agree
STAGE="$(mktemp -d)"; trap 'rm -rf "$CFG" "$STAGE"' EXIT
for f in studio/api/.env studio/web/.env.local apps/api/.env deploy/studio.env deploy/.mysql.env; do
  [[ -f "$CFG/$f" ]] || continue
  mkdir -p "$STAGE/$(dirname "$f")"; cp "$CFG/$f" "$STAGE/$f"
done
# the image the old server happened to have is not needed on a new one: deploy/mysql.compose.yml's own (MySQL 8.4)
sed -i.bak '/^STUDIO_MYSQL_IMAGE=/d' "$STAGE/deploy/.mysql.env" && rm -f "$STAGE/deploy/.mysql.env.bak"
if (( TEST )); then
  # a test copy must never resume, pause or replace the real sandboxes: no E2B, builds run on the server itself
  for f in studio/api/.env deploy/studio.env; do
    [[ -f "$STAGE/$f" ]] || continue
    sed -i.bak -e '/^E2B_API_KEY=/d' -e '/^STUDIO_E2B_TEMPLATE=/d' -e 's/^STUDIO_RUNNER=.*/STUDIO_RUNNER=local/' "$STAGE/$f" && rm -f "$STAGE/$f.bak"
  done
fi
# STUDIO_CHROME is found again by setup-server.sh (another OS may install the browser somewhere else)
sed -i.bak '/^STUDIO_CHROME=/d' "$STAGE/studio/api/.env" && rm -f "$STAGE/studio/api/.env.bak"
(cd "$STAGE" && COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata -czf - .) | remote "set -e; cd ~/$REPO_DIR; umask 077; tar -xzf - ; chmod 600 studio/api/.env deploy/studio.env deploy/.mysql.env apps/api/.env 2>/dev/null || true; echo restored: \$(ls -A deploy/studio.env deploy/.mysql.env studio/api/.env studio/web/.env.local apps/api/.env 2>/dev/null)"

step "Server setup (Docker, MySQL, Node, Bun, Chrome, Caddy, services): several minutes"
remote "cd ~/$REPO_DIR && rm -f deploy/.setup-done && bash deploy/setup-server.sh $DOMAIN" > "$BACKUP/restore-setup.log" 2>&1 || {
  tail -40 "$BACKUP/restore-setup.log" >&2; echo "setup-server.sh failed (whole log: $BACKUP/restore-setup.log)" >&2; exit 1; }
tail -12 "$BACKUP/restore-setup.log"
NEW_DOMAIN="$(remote "cat ~/$REPO_DIR/deploy/.domain")"
if [[ -n "$OLD_DOMAIN" && "$OLD_DOMAIN" != "$NEW_DOMAIN" ]]; then
  remote "cd ~/$REPO_DIR && for f in studio/api/.env studio/web/.env.local apps/api/.env deploy/studio.env; do [ -f \"\$f\" ] && sed -i 's#$OLD_DOMAIN#$NEW_DOMAIN#g' \"\$f\"; done; true"
fi

step "Database"
remote "cd ~/$REPO_DIR && set -a && . deploy/.mysql.env && set +a
  for i in \$(seq 1 60); do [ \"\$(sudo docker inspect -f '{{.State.Health.Status}}' studio-mysql 2>/dev/null)\" = healthy ] && break; sleep 3; done
  sudo docker exec -e MYSQL_PWD=\"\$MYSQL_ROOT_PASSWORD\" studio-mysql mysql -uroot -e 'SELECT VERSION()' -N"
gzip -dc "$BACKUP/studio_db.sql.gz" | remote "cd ~/$REPO_DIR && set -a && . deploy/.mysql.env && set +a && sudo docker exec -i -e MYSQL_PWD=\"\$MYSQL_ROOT_PASSWORD\" studio-mysql mysql -uroot"
remote "cd ~/$REPO_DIR && set -a && . deploy/.mysql.env && set +a && for t in \$(sudo docker exec -e MYSQL_PWD=\"\$MYSQL_ROOT_PASSWORD\" studio-mysql mysql -uroot -N -e 'SHOW TABLES FROM studio_db'); do
  printf '%s=' \"\$t\"; sudo docker exec -e MYSQL_PWD=\"\$MYSQL_ROOT_PASSWORD\" studio-mysql mysql -uroot -N -e \"SELECT COUNT(*) FROM studio_db.\\\`\$t\\\`\"; done" > "$BACKUP/restore-row-counts.txt"
if diff <(sort "$BACKUP/row-counts.txt") <(sort "$BACKUP/restore-row-counts.txt"); then
  echo "every table has the same number of rows as the backup ($(wc -l < "$BACKUP/row-counts.txt" | tr -d ' ') tables)"
else
  echo "the restored database differs from the backup (above)" >&2; exit 1
fi

step "Studio files (specs, generated apps and sites, studio-data)"
remote "cd ~/$REPO_DIR && tar -xzf - && echo specs: \$(ls specs | wc -l), gen-projects: \$(ls gen-projects 2>/dev/null | wc -l), gen-sites: \$(ls gen-sites 2>/dev/null | wc -l), studio-data: \$(du -sh studio-data | cut -f1)" < "$BACKUP/studio-data.tar.gz"
# every file and link in the archive is on the server: counted under the folders the archive holds
LIST="$(mktemp)"; tar -tzf "$BACKUP/studio-data.tar.gz" > "$LIST"
want="$(grep -vc '/$' "$LIST")"
roots="$(awk -F/ '{ print (($1 == "specs" || $1 == "gen-projects") && NF > 1 ? $1 "/" $2 : $1) }' "$LIST" | sort -u | tr '\n' ' ')"
rm -f "$LIST"
have="$(remote "cd ~/$REPO_DIR && find $roots ! -type d | wc -l" | tr -d ' ')"
echo "files in the backup: $want, on the server: $have"
[[ "$want" == "$have" ]] || { echo "some files did not arrive" >&2; exit 1; }

step "Build and start Studio (deploy.sh)"
remote "cd ~/$REPO_DIR && bash deploy/deploy.sh" > "$BACKUP/restore-deploy.log" 2>&1 || {
  tail -40 "$BACKUP/restore-deploy.log" >&2; echo "deploy.sh failed (whole log: $BACKUP/restore-deploy.log)" >&2; exit 1; }
tail -4 "$BACKUP/restore-deploy.log"

step "Checks"
remote "set -e
  curl -fsS http://127.0.0.1:3201/apis/v1/health; echo
  curl -fsS -o /dev/null -w 'login page %{http_code}\n' http://127.0.0.1:3200/login
  systemctl is-active studio-api studio-web caddy | tr '\n' ' '; echo
  grep -E '^(STUDIO_WEB_URL|STUDIO_PREVIEW_URL|GOOGLE_REDIRECT_URI|STUDIO_RUNNER|MODCTL_DB)=' ~/$REPO_DIR/studio/api/.env"
echo
echo "Restored. Studio: https://studio.$NEW_DOMAIN   API: https://api.$NEW_DOMAIN"
echo "Google Cloud Console > the OAuth client used by Studio: add"
echo "  Authorised JavaScript origin:  https://studio.$NEW_DOMAIN"
echo "  Authorised redirect URI:       https://api.$NEW_DOMAIN/apis/v1/auth/google/callback"
(( TEST )) && echo "(a --test copy: E2B is off, builds run on the server itself)"
exit 0
