#!/usr/bin/env bash
# Shows that setting up Studio left what was on the server before as it was.
#
#   bash deploy/old-data-check.sh record    # once, before deploy/setup-server.sh
#   bash deploy/old-data-check.sh compare   # any time after
#
# It records every existing Docker container (name, image, state, restart policy) and image, and for each old folder
# the number of files, their total size, and a fingerprint of every file's path, size and change time. It reads only.
# `compare` fails when a recorded container or image is gone or changed, or a recorded folder changed (which also
# happens when the old services are started again: they write to their folders).
#
# OLD_DATA_PATHS (space-separated) and OLD_DATA_RECORD override what is checked and where the record is kept.
set -euo pipefail

PATHS="${OLD_DATA_PATHS:-/deployments $HOME/deployments $HOME/charms-rpm-frontend $HOME/rpm-frontend-mehdi.tar.gz}"
RECORD="${OLD_DATA_RECORD:-$HOME/old-data-record.txt}"

containers() { # Studio's own database is not old data
  local ids
  ids="$(sudo docker ps -aq)"
  [[ -z "$ids" ]] && return 0
  # shellcheck disable=SC2086
  sudo docker inspect -f 'container {{.Name}} {{.Image}} {{.State.Status}} {{.HostConfig.RestartPolicy.Name}}' $ids \
    | grep -v '^container /studio-mysql ' | sort
}
images() { sudo docker images -aq --no-trunc | sort -u | sed 's/^/image /'; }
folders() {
  local p
  for p in $PATHS; do
    if ! sudo test -e "$p"; then echo "folder $p missing"; continue; fi
    local list; list="$(sudo find "$p" -type f -printf '%P\t%s\t%T@\n' | LC_ALL=C sort)"
    printf 'folder %s files=%s bytes=%s fingerprint=%s\n' "$p" \
      "$(printf '%s' "$list" | grep -c . || true)" \
      "$(printf '%s\n' "$list" | awk -F'\t' '{s+=$2} END {printf "%.0f", s}')" \
      "$(printf '%s' "$list" | sha256sum | cut -c1-16)"
  done
}

case "${1:-}" in
  record)
    if [[ -f "$RECORD" ]]; then echo "a record exists already ($RECORD); it is kept as it is" >&2; exit 1; fi
    { containers; images; folders; } > "$RECORD"
    echo "recorded $(grep -c '^container ' "$RECORD" || true) containers, $(grep -c '^image ' "$RECORD" || true) images and these folders ($RECORD):"
    grep '^folder ' "$RECORD"
    ;;
  compare)
    [[ -f "$RECORD" ]] || { echo "no record: run 'record' first" >&2; exit 1; }
    now="$(containers; images; folders)"
    # every recorded line must still be there exactly (new containers and images, Studio's, are fine)
    gone="$(grep -vxF -f <(printf '%s\n' "$now") "$RECORD" || true)"
    if [[ -n "$gone" ]]; then
      echo "OLD DATA CHANGED. Recorded, but not the same now:" >&2
      printf '%s\n' "$gone" >&2
      exit 1
    fi
    echo "old data unchanged: $(grep -c '^container ' "$RECORD" || true) containers, $(grep -c '^image ' "$RECORD" || true) images, $(grep -c '^folder ' "$RECORD" || true) folders"
    ;;
  *) echo "usage: $0 record|compare" >&2; exit 2 ;;
esac
