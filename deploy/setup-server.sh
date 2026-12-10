#!/usr/bin/env bash
# One-time setup of an Ubuntu server (22.04 / 24.04, ARM or x86; 26.04 x86) for Studio. Safe to run again.
# It deletes nothing that is already on the server (containers, images, other folders).
# Run it from the cloned repo, as your normal user (it uses sudo where needed):
#
#   bash deploy/setup-server.sh                 # no domain (testing): https://studio.<server-ip>.sslip.io
#   bash deploy/setup-server.sh example.com     # your own domain on Cloudflare
#
# It installs: Docker (when missing) + MySQL (local only), Node 24, Bun, a browser (for screenshots), Caddy,
# a 2 GB swap file, opens ports 80/443 where the server blocks them, and the Caddy config and two Studio services.
# Then fill deploy/studio.env and run deploy/deploy.sh. See docs/studio-deployment-guide.md.
set -euo pipefail

DOMAIN="${1:-}"
if [[ -z "$DOMAIN" ]]; then
  # No domain: the server's public address on sslip.io (any <name>.<ip>.sslip.io points back to <ip>).
  IP="$(curl -fsS --max-time 10 https://api.ipify.org || curl -fsS --max-time 10 https://ifconfig.me)"
  [[ "$IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "could not find this server's public IP; pass a domain instead" >&2; exit 1; }
  DOMAIN="$IP.sslip.io"
  MODE="nodomain"
else
  MODE="cloudflare"
fi
echo "Studio will be at https://studio.$DOMAIN"

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
USER_NAME="$(id -un)"
HOME_DIR="$HOME"
NODE_VERSION="24.19.0"
BUN_VERSION="bun-v1.3.14"
ARCH="$(uname -m)"
case "$ARCH" in
  aarch64|arm64) NODE_ARCH="arm64" ;;
  x86_64|amd64) NODE_ARCH="x64" ;;
  *) echo "unsupported CPU: $ARCH" >&2; exit 1 ;;
esac

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

# apt: ask nothing, and only list (never restart by itself) services that use an updated library
# (a fresh server installs its first updates at boot: wait up to 10 minutes for them instead of failing)
apt_install() { sudo DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l apt-get -o DPkg::Lock::Timeout=600 install -y "$@"; }

step "Free disk space"
need_gb=12
[[ -f "$REPO/deploy/.setup-done" ]] && need_gb=3
free_gb="$(df -Pk "$REPO" | awk 'NR==2 {print int($4/1048576)}')"
echo "${free_gb} GB free (at least ${need_gb} GB needed)"
(( free_gb >= need_gb )) || { echo "not enough free disk space; nothing was changed" >&2; exit 1; }

step "System packages"
sudo apt-get update -y
apt_install git curl unzip xz-utils ca-certificates gnupg debian-keyring debian-archive-keyring \
  apt-transport-https build-essential python3 ffmpeg rsync

step "Docker"
# a server that already runs Docker (from Docker's own packages, say) keeps it: Ubuntu's docker.io conflicts with those
if ! command -v docker >/dev/null; then
  apt_install docker.io docker-compose-v2
fi
sudo systemctl enable --now docker
sudo docker compose version >/dev/null 2>&1 || { echo "Docker is installed without Compose: install docker-compose-plugin (or docker-compose-v2), then run this again" >&2; exit 1; }
sudo usermod -aG docker "$USER_NAME"

step "Swap file (2 GB): room for short peaks above RAM"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

step "Node.js $NODE_VERSION (official build, checksum verified)"
if ! command -v node >/dev/null || [[ "$(node -v)" != "v$NODE_VERSION" ]]; then
  tmp="$(mktemp -d)"
  file="node-v$NODE_VERSION-linux-$NODE_ARCH.tar.xz"
  curl -fsSLo "$tmp/$file" "https://nodejs.org/dist/v$NODE_VERSION/$file"
  curl -fsSLo "$tmp/SHASUMS256.txt" "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt"
  (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c -)
  sudo tar -xJf "$tmp/$file" -C /usr/local --strip-components=1
  rm -rf "$tmp"
fi
node -v

step "Bun ($BUN_VERSION)"
if ! command -v "$HOME_DIR/.bun/bin/bun" >/dev/null; then
  curl -fsSL https://bun.sh/install | bash -s "$BUN_VERSION"
fi
export PATH="$HOME_DIR/.bun/bin:$PATH"
bun --version

step "MySQL 8 (Docker, reachable only from this server)"
MYSQL_ENV="$REPO/deploy/.mysql.env"
if [[ ! -f "$MYSQL_ENV" ]]; then
  printf 'MYSQL_ROOT_PASSWORD=%s\n' "$(openssl rand -hex 24)" > "$MYSQL_ENV"
  chmod 600 "$MYSQL_ENV"
fi
# a MySQL 8.4 image already on this server is used as it is (no second download)
if ! grep -q '^STUDIO_MYSQL_IMAGE=' "$MYSQL_ENV" \
  && sudo docker image inspect mysql:8 --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep -q '^MYSQL_VERSION=8\.4\.'; then
  echo 'STUDIO_MYSQL_IMAGE=mysql:8' >> "$MYSQL_ENV"
fi
sudo docker compose -f "$REPO/deploy/mysql.compose.yml" --env-file "$MYSQL_ENV" up -d

step "Caddy"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y
  apt_install caddy
fi
if [[ "$MODE" == "nodomain" ]]; then
  sudo cp "$REPO/deploy/Caddyfile.nodomain" /etc/caddy/Caddyfile
else
  sudo cp "$REPO/deploy/Caddyfile" /etc/caddy/Caddyfile
fi
echo "STUDIO_DOMAIN=$DOMAIN" | sudo tee /etc/default/caddy >/dev/null
sudo mkdir -p /etc/systemd/system/caddy.service.d
printf '[Service]\nEnvironmentFile=/etc/default/caddy\n' | sudo tee /etc/systemd/system/caddy.service.d/studio.conf >/dev/null

step "Firewall: 80 and 443"
# only a server whose own firewall blocks traffic (Oracle images do, in iptables) needs rules; elsewhere the cloud's
# security list is the only gate, and the server's rules are left as they are
if sudo iptables -S INPUT 2>/dev/null | grep -Eq -- '-j (REJECT|DROP)|^-P INPUT (DROP|REJECT)'; then
  apt_install netfilter-persistent iptables-persistent
  for port in 80 443; do
    sudo iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null \
      || sudo iptables -I INPUT 1 -p tcp --dport "$port" -m state --state NEW -j ACCEPT
  done
  sudo netfilter-persistent save
else
  echo "this server blocks nothing itself; open 80 and 443 in the cloud's security group"
fi

step "Dependencies (Studio and its tools only)"
cd "$REPO"
bun install --filter './studio/*' --filter './tools/*'

step "Browser (for build screenshots and browser package bundles)"
# shellcheck disable=SC1091
. /etc/os-release
if [[ "${ID:-}" == ubuntu && "$NODE_ARCH" == x64 && "${VERSION_ID%%.*}" -ge 26 ]]; then
  # Playwright has no Chromium build for Ubuntu 26.04: Google Chrome, from Google's signed package source
  if ! command -v google-chrome-stable >/dev/null; then
    # the package must not add a second copy of its source (apt refuses two with different keys)
    echo 'repo_add_once="false"' | sudo tee /etc/default/google-chrome >/dev/null
    curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | sudo gpg --dearmor --yes -o /usr/share/keyrings/google-chrome.gpg
    echo 'deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main' \
      | sudo tee /etc/apt/sources.list.d/google-chrome.list >/dev/null
    sudo apt-get update -y
    apt_install google-chrome-stable
  fi
  CHROME="$(command -v google-chrome-stable)"
else
  (cd studio/builder && ./node_modules/.bin/playwright-core install --with-deps chromium)
  CHROME="$(ls -d "$HOME_DIR"/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | sort | tail -1 || true)"
fi
[[ -n "$CHROME" ]] || { echo "no browser was installed" >&2; exit 1; }
echo "Browser: $CHROME ($("$CHROME" --version 2>/dev/null || echo 'version unknown'))"
echo "$CHROME" > "$REPO/deploy/.chrome-path"

step "Studio services"
for unit in studio-api studio-web; do
  sed -e "s#__USER__#$USER_NAME#g" -e "s#__REPO__#$REPO#g" -e "s#__HOME__#$HOME_DIR#g" \
    "$REPO/deploy/$unit.service" | sudo tee "/etc/systemd/system/$unit.service" >/dev/null
done
sudo systemctl daemon-reload
sudo systemctl enable studio-api studio-web
# Caddy was started with its own default page when it was installed: start it again with Studio's settings (with a
# domain on Cloudflare, only after the origin certificate is in place: the steps below say so)
if [[ "$MODE" == "nodomain" ]]; then sudo systemctl restart caddy; fi

# deploy.sh reads the address from here when deploy/studio.env leaves DOMAIN empty
echo "$DOMAIN" > "$REPO/deploy/.domain"
# the downloaded installer files only (installed programs stay)
sudo apt-get clean
touch "$REPO/deploy/.setup-done"

if [[ "$MODE" == "nodomain" ]]; then
  cat <<EOF

Done. Studio's addresses (HTTPS certificates are made automatically on first visit):
  Studio:  https://studio.$DOMAIN
  API:     https://api.$DOMAIN
Next:
  1. Google Cloud > your OAuth client: add
       Authorised JavaScript origin:  https://studio.$DOMAIN
       Authorised redirect URI:       https://api.$DOMAIN/apis/v1/auth/google/callback
  2. cp deploy/studio.env.example deploy/studio.env && nano deploy/studio.env   (API key, Google, admin email; leave DOMAIN empty)
  3. Log out and back in (for the docker group), then: bash deploy/deploy.sh
EOF
else
  cat <<EOF

Done. Next:
  1. Cloudflare > SSL/TLS > Origin Server > Create certificate (hosts: $DOMAIN, *.$DOMAIN), then save it on this server:
       sudo nano /etc/caddy/origin.pem    # the certificate
       sudo nano /etc/caddy/origin.key    # the private key
       sudo chown caddy:caddy /etc/caddy/origin.* && sudo chmod 600 /etc/caddy/origin.key
       sudo systemctl restart caddy
  2. cp deploy/studio.env.example deploy/studio.env && nano deploy/studio.env   (DOMAIN=$DOMAIN, API key, Google)
  3. Log out and back in (for the docker group), then: bash deploy/deploy.sh
EOF
fi
