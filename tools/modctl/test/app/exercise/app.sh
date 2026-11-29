#!/bin/bash
# One generated app for testing:  app.sh start|stop|snapshot|restore <slug>
# `start` makes a production web build (also the full type check) and starts web + API; `snapshot`/`restore` keep the demo data.
set -u
CMD=$1; SLUG=$2
ROOT=$(cd "$(dirname "$0")/../../../../.." && pwd)
APP="$ROOT/gen-projects/$SLUG"; OUT="${CAMPAIGN_OUT:-$ROOT/studio-data/campaign/2026-11-27-20apps}/test/$SLUG"; mkdir -p "$OUT"
URL=$(sed -n 's/^DATABASE_URL=//p' "$APP/api/.env" | tr -d "\"'")
PASS=$(echo "$URL" | sed -E 's#mysql://[^:]*:([^@]*)@.*#\1#'); DB=$(echo "$URL" | sed -E 's#.*/([^/?]+)(\?.*)?$#\1#')
read -r WEB API < <(python3 -c "import json;d=json.load(open('$ROOT/specs/$SLUG/$SLUG.manifest.json'))['app']['dev'];print(d['webPort'],d['apiPort'])")
free_port() { for p in $(lsof -ti tcp:$1 -sTCP:LISTEN); do kill $p; done; }
case $CMD in
  snapshot) docker exec -e MYSQL_PWD="$PASS" mysql-db mysqldump -uroot --single-transaction --add-drop-table "$DB" > "$OUT/db-snapshot.sql" && echo "snapshot $DB: $(wc -c < "$OUT/db-snapshot.sql") bytes" ;;
  restore) docker exec -i -e MYSQL_PWD="$PASS" mysql-db mysql -uroot "$DB" < "$OUT/db-snapshot.sql" && echo "restored $DB" ;;
  stop) free_port $WEB; free_port $API; rm -rf "$APP/web/.next"; echo stopped ;;
  start)
    free_port $WEB; free_port $API
    (cd "$APP/api" || exit 1; bunx prisma generate >/dev/null 2>&1; nohup bun run start > "$OUT/api.log" 2>&1 < /dev/null &)
    (cd "$APP/web" && bun run build > "$OUT/web-build.log" 2>&1) || { echo "WEB BUILD FAILED"; tail -40 "$OUT/web-build.log"; exit 1; }
    (cd "$APP/web" || exit 1; nohup ./node_modules/.bin/next start -p $WEB > "$OUT/web.log" 2>&1 < /dev/null &)
    for i in $(seq 1 90); do
      w=$(curl -s -o /dev/null -w '%{http_code}' -m 5 http://localhost:$WEB); a=$(curl -s -o /dev/null -w '%{http_code}' -m 5 http://localhost:$API/apis/v1/health)
      [ "$w" = 200 ] && [ "$a" = 200 ] && { echo "up web :$WEB api :$API"; exit 0; }; /bin/sleep 2
    done; echo "did not come up: web $w api $a"; tail -20 "$OUT/api.log"; exit 1 ;;
esac
