#!/usr/bin/env bash
# Runs the Sleepers migration (ADR 0065) against a throwaway local Postgres
# holding a stand-in for the live schema with rows from before it, twice: the
# second run must change nothing and backfill nothing. Then the assertions in
# supabase/tests/sleepers/: the backfill, a Sleeper tied only to its own
# Customer's order lines, links and fittings, a link per person, and only the
# service role can read any of it.
#
#   ./scripts/check-sleepers-sql.sh
#
# Needs a local Postgres 15+ (initdb, pg_ctl, psql). Not part of CI.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
BEFORE=(
  supabase/migrations/20261105155549_customer_pillows.sql
  supabase/migrations/20261107090000_customer_pillow_readjustment.sql
  supabase/migrations/20261215100000_staff_fitting_records.sql
)
MIGRATION=supabase/migrations/20261215110000_sleepers.sql
ASSERTS=(supabase/tests/sleepers/assert-*.sql)

DIR="$(mktemp -d)"
chmod 777 "$DIR"
RUN=()
if [ "$(id -u)" = 0 ]; then RUN=(su postgres -c); fi
pg() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
cleanup() { pg "$BIN/pg_ctl -D $DIR/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT

pg "$BIN/initdb -D $DIR/data -A trust -U postgres" >/dev/null
pg "$BIN/pg_ctl -D $DIR/data -l $DIR/log -o '-k $DIR -p 5598 -c listen_addresses=' -w start" >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -h "$DIR" -p 5598 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

"${PSQL[@]}" -f supabase/tests/sleepers/fixture.sql >/dev/null
for m in "${BEFORE[@]}"; do
  "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
done
"${PSQL[@]}" -f supabase/tests/sleepers/links-before.sql >/dev/null

STATE="select (select count(*) from public.customer_sleepers) || '/' ||
               (select count(*) from public.order_item_sleepers) || '/' ||
               (select coalesce(string_agg(id::text || name, ',' order by id), '') from public.customer_sleepers)"
"${PSQL[@]}" -1 -f "$MIGRATION" >/dev/null || { echo "FAIL: $MIGRATION (pass 1)"; exit 1; }
FIRST="$("${PSQL[@]}" -t -A -c "$STATE")"
# Staff rename Mum between the runs: the second run must not make a new "Mum".
"${PSQL[@]}" -c "update public.customer_sleepers set name = 'Mother' where name = 'Mum'" >/dev/null
"${PSQL[@]}" -1 -f "$MIGRATION" >/dev/null || { echo "FAIL: $MIGRATION (pass 2)"; exit 1; }
"${PSQL[@]}" -c "update public.customer_sleepers set name = 'Mum' where name = 'Mother'" >/dev/null
SECOND="$("${PSQL[@]}" -t -A -c "$STATE")"
if [ "$FIRST" != "$SECOND" ]; then
  echo "FAIL: the second run changed the backfill: ${FIRST%%/*} -> ${SECOND%%/*}"; exit 1
fi
echo "migration ran twice; second run backfilled nothing (sleepers/answers: $(cut -d/ -f1,2 <<<"$SECOND"))"

for a in "${ASSERTS[@]}"; do
  "${PSQL[@]}" -t -A -f "$a" || { echo "FAIL: $a"; exit 1; }
  echo "ok: $a"
done
echo "sleepers sql ok (1 migration, run twice; ${#ASSERTS[@]} assert files)"
