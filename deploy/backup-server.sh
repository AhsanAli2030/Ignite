#!/usr/bin/env bash
# Run on YOUR computer: copies everything a Studio server holds that git does not, into one folder here,
# so deploy/restore-server.sh can rebuild the same Studio on another server (docs/studio-move-server.md).
#
#   bash deploy/backup-server.sh ubuntu@<server-ip> <ssh-key.pem> [backup-folder] [--with-old-data]
#
# It writes (default folder ~/studio-server-backup-<date>):
#   studio_db.sql.gz     the Studio database (mysqldump, one consistent snapshot)
#   studio-data.tar.gz   specs/ and gen-projects/ that git does not track, gen-sites/, site-specs/, studio-data/
#                        (no node_modules: they are installed again)
#   config.tar.gz        the env files with every secret, the MySQL password, Caddy + service files, the GitHub
#                        deploy key, and facts about the server (git commit, OS, Node, Bun) in tmp/cfgmeta/
#   row-counts.txt       rows per table, which restore-server.sh checks the restored database against
#   SHA256SUMS           checksums of the above
#   old-data/            with --with-old-data: every folder and container image that was on the server before Studio
#
# Nothing is written on the server except small files under /tmp; every archive streams straight here, so a server
# with little free disk can still be copied. The folder holds secrets: it is made readable by you only.
set -euo pipefail

[[ $# -ge 2 ]] || { echo "usage: bash deploy/backup-server.sh ubuntu@<server-ip> <ssh-key.pem> [backup-folder] [--with-old-data]" >&2; exit 2; }
HOST="$1"; KEY="$2"; shift 2
DEST=""; OLD=0
for a in "$@"; do
  case "$a" in
    --with-old-data) OLD=1 ;;
    *) DEST="$a" ;;
  esac
done
DEST="${DEST:-$HOME/studio-server-backup-$(date +%Y%m%d)}"
REMOTE_REPO="${STUDIO_REMOTE_REPO:-studio}"   # the checkout's folder in the server user's home
[[ -f "$KEY" ]] || { echo "no SSH key at $KEY" >&2; exit 1; }
mkdir -p "$DEST"; chmod 700 "$DEST"
SSH=(ssh -i "$KEY" -o BatchMode=yes -o ServerAliveInterval=30 "$HOST")
step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

step "Studio database"
"${SSH[@]}" "cd ~/$REMOTE_REPO && set -a && . deploy/.mysql.env && set +a && sudo docker exec -e MYSQL_PWD=\"\$MYSQL_ROOT_PASSWORD\" studio-mysql \
  mysqldump -uroot --single-transaction --quick --routines --triggers --events --hex-blob --set-gtid-purged=OFF --databases studio_db | gzip -c" \
  > "$DEST/studio_db.sql.gz.part"
gzip -t "$DEST/studio_db.sql.gz.part"
gzip -dc "$DEST/studio_db.sql.gz.part" | tail -c 200 | grep -q 'Dump completed' || { echo "the dump did not complete" >&2; exit 1; }
mv "$DEST/studio_db.sql.gz.part" "$DEST/studio_db.sql.gz"
"${SSH[@]}" "cd ~/$REMOTE_REPO && set -a && . deploy/.mysql.env && set +a && for t in \$(sudo docker exec -e MYSQL_PWD=\"\$MYSQL_ROOT_PASSWORD\" studio-mysql mysql -uroot -N -e 'SHOW TABLES FROM studio_db'); do
  printf '%s=' \"\$t\"; sudo docker exec -e MYSQL_PWD=\"\$MYSQL_ROOT_PASSWORD\" studio-mysql mysql -uroot -N -e \"SELECT COUNT(*) FROM studio_db.\\\`\$t\\\`\"; done" > "$DEST/row-counts.txt"
cat "$DEST/row-counts.txt"

step "Config, secrets and server facts"
"${SSH[@]}" "set -e; cd ~/$REMOTE_REPO; rm -rf /tmp/cfgmeta; mkdir -p /tmp/cfgmeta
  git rev-parse HEAD > /tmp/cfgmeta/git-commit; git rev-parse --abbrev-ref HEAD > /tmp/cfgmeta/git-branch; git remote get-url origin > /tmp/cfgmeta/git-remote
  cp .git/info/sparse-checkout /tmp/cfgmeta/sparse-checkout 2>/dev/null || true
  . /etc/os-release; echo \"\$PRETTY_NAME \$(uname -m)\" > /tmp/cfgmeta/os; node -v > /tmp/cfgmeta/node; ~/.bun/bin/bun --version > /tmp/cfgmeta/bun
  df -h > /tmp/cfgmeta/df; free -h > /tmp/cfgmeta/free; crontab -l > /tmp/cfgmeta/crontab 2>&1 || true
  files=''; for f in studio/api/.env studio/web/.env.local apps/api/.env deploy/studio.env deploy/.mysql.env deploy/.domain deploy/.chrome-path; do [ -f \"\$f\" ] && files=\"\$files \$f\"; done
  sys=''; for f in etc/caddy etc/default/caddy etc/systemd/system/studio-api.service etc/systemd/system/studio-web.service etc/systemd/system/caddy.service.d \
      \"\${HOME#/}/.ssh/github_studio\" \"\${HOME#/}/.ssh/github_studio.pub\" \"\${HOME#/}/.ssh/config\" tmp/cfgmeta; do sudo test -e \"/\$f\" && sys=\"\$sys \$f\"; done
  sudo tar -cf - \$files -C / \$sys | gzip -c" > "$DEST/config.tar.gz"
chmod 600 "$DEST/config.tar.gz"
tar -tzf "$DEST/config.tar.gz" | grep -q 'studio/api/.env' || { echo "config.tar.gz holds no studio/api/.env" >&2; exit 1; }

step "Studio files (specs, generated apps and sites, studio-data)"
# untracked specs and generated projects, and the folders git ignores; never node_modules (installed again)
"${SSH[@]}" "set -e; cd ~/$REMOTE_REPO
  { git ls-files --others --directory --no-empty-directory -- specs gen-projects; for d in gen-sites site-specs studio-data; do [ -d \"\$d\" ] && echo \"\$d\"; done; } > /tmp/studio-data-list
  tar --warning=no-file-changed -cf - --exclude=node_modules --exclude=.turbo -T /tmp/studio-data-list | gzip -1" > "$DEST/studio-data.tar.gz.part"
gzip -t "$DEST/studio-data.tar.gz.part"
mv "$DEST/studio-data.tar.gz.part" "$DEST/studio-data.tar.gz"

if (( OLD )); then
  step "Old data from before Studio (folders, container settings, images)"
  mkdir -p "$DEST/old-data"
  "${SSH[@]}" "sudo docker ps -a --format '{{.Names}}' | xargs -r sudo docker inspect" > "$DEST/old-data/containers.inspect.json"
  "${SSH[@]}" "sudo docker images --format '{{.Repository}}:{{.Tag}} {{.ID}} {{.Size}}'" > "$DEST/old-data/images.txt"
  # one archive of the folders (paths kept from /, so `sudo tar -xzf folders.tar.gz -C /` puts them back); a path that is
  # not there is left out. OLD_DATA_PATHS (spaces between, ~ for the server user's home) replaces the list.
  OLD_DATA_PATHS="${OLD_DATA_PATHS:-/deployments ~/deployments ~/charms-rpm-frontend ~/rpm-frontend-mehdi.tar.gz ~/stop-record-* ~/old-data-record.txt ~/.aws}"
  "${SSH[@]}" "set -e; list=''; for x in ${OLD_DATA_PATHS//\~/\$HOME}; do sudo test -e \"\$x\" && list=\"\$list \${x#/}\"; done; echo \"folders:\$list\" >&2
    sudo tar -cf - -C / \$list | gzip -1" > "$DEST/old-data/folders.tar.gz"
  gzip -t "$DEST/old-data/folders.tar.gz"
  # images that are not on a public registry are kept whole (`docker load -i` brings one back)
  for img in $("${SSH[@]}" "sudo docker images --format '{{.Repository}}:{{.Tag}}'" | grep -vE '^(mysql|phpmyadmin|jonasal/nginx-certbot|<none>)'); do
    echo "  image $img"
    "${SSH[@]}" "sudo docker save '$img' | gzip -1" > "$DEST/old-data/image-$(echo "$img" | tr '/:' '__').tar.gz"
  done
fi

step "Checksums"
(cd "$DEST" && find . -type f ! -name SHA256SUMS ! -name '*.part' -print0 | sort -z | xargs -0 shasum -a 256 > SHA256SUMS)
du -sh "$DEST"
echo "Backup written to $DEST (it holds secrets: keep it private)."
