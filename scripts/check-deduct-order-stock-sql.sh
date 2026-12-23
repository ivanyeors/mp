#!/usr/bin/env bash
# An Order's stock leaves once (deduct_order_stock, migration 20261223100000).
# Applies every migration to a throwaway local Postgres holding Supabase's
# stand-ins (supabase/tests/supabase-stand-in.sql), the migration twice, then:
#   - supabase/tests/deduct-order-stock/assert-once.sql: a write that fails
#     part-way leaves the ledger, the Variants' own counts and the claim as
#     they were; the retry takes each line once; a later call takes nothing;
#   - the race: a second call for the same Order waits for the first. It takes
#     nothing if the first is saved, and takes everything if the first fails.
#
#   ./scripts/check-deduct-order-stock-sql.sh
#   TARGET=/path/to/variant.sql ./scripts/check-deduct-order-stock-sql.sh
#
# TARGET runs a variant of the migration in its place (to watch a broken one
# fail). Needs a local Postgres 15+ (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261223100000_deduct_order_stock.sql
TARGET="${TARGET:-$MIGRATION}"
TESTS=supabase/tests/deduct-order-stock
PORT=5605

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

"${PSQL[@]}" -f supabase/tests/supabase-stand-in.sql >/dev/null
n=0
for m in $(ls supabase/migrations/*.sql | sort); do
  f="$m"
  if [ "$m" = "$MIGRATION" ]; then f="$TARGET"; fi
  "${PSQL[@]}" -1 -f "$f" >/dev/null || { echo "FAIL: $f"; exit 1; }
  n=$((n + 1))
done
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || { echo "FAIL: $TARGET (pass 2)"; exit 1; }

for a in seed assert-once; do
  "${PSQL[@]}" -t -A -f "$TESTS/$a.sql" >/dev/null || { echo "FAIL: $TESTS/$a.sql"; exit 1; }
done

# The race, in two sessions. race <order> <commit|rollback> <answer the second must get>
race() {
  local order="$1" end="$2" want="$3" first start waited got rows
  local call="select public.deduct_order_stock('$order', '[{\"item_id\": 900101, \"quantity_signed\": -1}]')"
  "${PSQL[@]}" -t -A >/dev/null <<SQL &
begin;
$call;
select pg_sleep(2);
$end;
SQL
  first=$!
  sleep 0.7
  start=$(date +%s%N)
  got="$("${PSQL[@]}" -t -A -c "$call")"
  waited=$(( ($(date +%s%N) - start) / 1000000 ))
  wait "$first"
  [ "$waited" -ge 700 ] || { echo "FAIL: the second call did not wait for the first (${waited} ms, first: $end)"; exit 1; }
  [ "$got" = "$want" ] || { echo "FAIL: the second call got '$got', want '$want' (first: $end)"; exit 1; }
  rows="$("${PSQL[@]}" -t -A -c "select count(*) from public.inventory_transactions where metadata->>'order_id' = '$order'")"
  [ "$rows" = 1 ] || { echo "FAIL: $rows sale rows, want 1 (first: $end)"; exit 1; }
}
race de000000-0000-4000-8000-0000000000b5 commit already_deducted
race de000000-0000-4000-8000-0000000000b6 rollback deducted

echo "deduct order stock sql ok ($n migrations; $TARGET twice; assert-once; the race both ways)"
