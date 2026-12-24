#!/usr/bin/env bash
# The Home visit fee's row (PRD-home-visits slice 02). The migrations up to
# 20261224100000 applied to a throwaway local Postgres holding Supabase's
# stand-ins (supabase/tests/supabase-stand-in.sql), then:
#   - supabase/tests/home-visit-fee/assert-before.sql: without the migration the
#     key is refused by the constraint the Costings save route names;
#   - the migration twice, with assert-after.sql after each: home_visit at $0,
#     the other fees untouched, and a fee set in between kept;
#   - every later migration.
#
#   ./scripts/check-home-visit-fee-sql.sh
#   TARGET=/path/to/variant.sql ./scripts/check-home-visit-fee-sql.sh
#
# TARGET runs a variant of the migration in its place (to watch a broken one
# fail). Needs a local Postgres 15+ (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261224100000_home_visit_service_price.sql
TARGET="${TARGET:-$MIGRATION}"
TESTS=supabase/tests/home-visit-fee
PORT=5606

DIR="$(mktemp -d)"
chmod 777 "$DIR"
RUN=()
if [ "$(id -u)" = 0 ]; then RUN=(su postgres -c); fi
pg() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
cleanup() { pg "$BIN/pg_ctl -D $DIR/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT

pg "$BIN/initdb -D $DIR/data -A trust -U postgres" >/dev/null
pg "$BIN/pg_ctl -D $DIR/data -l $DIR/log -o '-k $DIR -p $PORT -c listen_addresses=' -w start" >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -h "$DIR" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)
run() { "${PSQL[@]}" "$@" >/dev/null || { echo "FAIL: $*"; exit 1; }; }

run -f supabase/tests/supabase-stand-in.sql
later=()
for m in $(ls supabase/migrations/*.sql | sort); do
  if [[ "$m" < "$MIGRATION" ]]; then run -1 -f "$m"; elif [ "$m" != "$MIGRATION" ]; then later+=("$m"); fi
done
run -f "$TESTS/assert-before.sql"
echo "ok: before the migration home_visit is refused by service_prices_key_check"

run -1 -f "$TARGET"
run -v fee=0 -f "$TESTS/assert-after.sql"
echo "ok: $TARGET (pass 1), home_visit at 0"

run -c "update service_prices set msrp = 25 where key = 'home_visit'"
run -1 -f "$TARGET"
run -v fee=25 -f "$TESTS/assert-after.sql"
echo "ok: $TARGET (pass 2), a fee of 25 kept"

for m in ${later[@]+"${later[@]}"}; do run -1 -f "$m"; done
echo "home visit fee sql ok"
