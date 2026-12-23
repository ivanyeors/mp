#!/usr/bin/env bash
# An Order's stock leaves once, and an altered filling it uses is made from its
# base (deduct_order_stock, migrations 20261223100000 and 20261223130000).
# Applies every migration to a throwaway local Postgres holding Supabase's
# stand-ins (supabase/tests/supabase-stand-in.sql), the newer one twice, then:
#   - supabase/tests/deduct-order-stock/assert-once.sql: a write that fails
#     part-way leaves the ledger, the Variants' own counts and the claim as
#     they were; the retry takes each line once; a later call takes nothing;
#   - the race: a second call for the same Order waits for the first. It takes
#     nothing if the first is saved, and takes everything if the first fails;
#   - assert-made-when-used.sql (ADR 0076): what each sale writes for an altered
#     filling, delivered twice, and undone whole when a later write fails;
#   - agrees-with-rule.ts: the same rows as drawOnBases, over a grid of counts;
#   - the race for the last ready-made pouch: two Orders, one conversion; and
#     the locks are taken in Item order whatever order the lines are in.
#
#   ./scripts/check-deduct-order-stock-sql.sh
#   TARGET=/path/to/variant.sql ./scripts/check-deduct-order-stock-sql.sh
#
# TARGET runs a variant of the migration in its place (to watch a broken one
# fail). Needs a local Postgres 15+ (initdb, pg_ctl, psql) and node_modules.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261223130000_altered_filling_made_when_used.sql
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

for a in seed assert-once assert-made-when-used; do
  "${PSQL[@]}" -t -A -f "$TESTS/$a.sql" >/dev/null || { echo "FAIL: $TESTS/$a.sql"; exit 1; }
done

STOCK_CHECK_DATABASE_URL="postgresql://postgres@/postgres?host=$DIR&port=$PORT" \
  node_modules/.bin/tsx "$TESTS/agrees-with-rule.ts" || { echo "FAIL: $TESTS/agrees-with-rule.ts"; exit 1; }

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

# Two Orders, one ready-made pouch of 900113 left, each taking 1.
# last_pouch <first order> <second order> <commit|rollback> <conversions> <own after> <base after>
last_pouch() {
  local end="$3" first start waited got
  local sale="'[{\"item_id\": 900113, \"quantity_signed\": -1}]'"
  "${PSQL[@]}" >/dev/null <<SQL
insert into public.inventory_transactions (item_id, quantity_signed, reason)
select i.id, i.want - coalesce(b.on_hand, 0), 'adjustment'
  from (values (900113, 1), (900110, 50)) i(id, want)
  left join public.inventory_balances b on b.item_id = i.id
 where i.want <> coalesce(b.on_hand, 0);
SQL
  "${PSQL[@]}" -t -A >/dev/null <<SQL &
begin;
select public.deduct_order_stock('$1', $sale);
select pg_sleep(2);
$end;
SQL
  first=$!
  sleep 0.7
  start=$(date +%s%N)
  got="$("${PSQL[@]}" -t -A -c "select public.deduct_order_stock('$2', $sale)")"
  waited=$(( ($(date +%s%N) - start) / 1000000 ))
  wait "$first"
  [ "$got" = deducted ] || { echo "FAIL: the second Order got '$got' (first: $end)"; exit 1; }
  got="$("${PSQL[@]}" -t -A -c "select
    (select count(*) from public.inventory_transactions where item_id = 900113 and reason = 'assemble' and metadata->>'order_id' in ('$1', '$2'))
    || ' made, own ' || (select trim_scale(on_hand) from public.inventory_balances where item_id = 900113)
    || ', base ' || (select trim_scale(on_hand) from public.inventory_balances where item_id = 900110)")"
  [ "$got" = "$4 made, own $5, base $6" ] || { echo "FAIL: the last ready-made pouch: got '$got', want '$4 made, own $5, base $6' (first: $end)"; exit 1; }
  [ "$waited" -ge 700 ] || { echo "FAIL: the second Order did not wait for the first (${waited} ms, first: $end)"; exit 1; }
}
last_pouch de000000-0000-4000-8000-0000000000c1 de000000-0000-4000-8000-0000000000c2 commit 1 0 49
last_pouch de000000-0000-4000-8000-0000000000c3 de000000-0000-4000-8000-0000000000c4 rollback 0 0 50

# Lines listed high to low, with the higher Item's lock held elsewhere: the
# call must be waiting for it with the lower Item's lock already taken.
"${PSQL[@]}" >/dev/null <<SQL &
begin;
select pg_advisory_xact_lock(hashtext('altered_filling'), 900113);
select pg_sleep(2);
commit;
SQL
holder=$!
sleep 0.5
"${PSQL[@]}" >/dev/null -c "select public.deduct_order_stock('de000000-0000-4000-8000-0000000000c5',
  '[{\"item_id\": 900113, \"quantity_signed\": -1}, {\"item_id\": 900111, \"quantity_signed\": -1}]')" &
caller=$!
sleep 0.7
locks="$("${PSQL[@]}" -t -A -c "select string_agg(objid || case when granted then ' held' else ' waiting' end, ', ' order by objid, granted)
  from pg_locks where locktype = 'advisory' and classid = (hashtext('altered_filling')::bigint & 4294967295)::oid")"
wait "$holder" "$caller"
[ "$locks" = "900111 held, 900113 waiting, 900113 held" ] || { echo "FAIL: locks not taken in Item order: '$locks'"; exit 1; }

echo "deduct order stock sql ok ($n migrations; $TARGET twice; assert-once; the race both ways; made when used; agrees with drawOnBases; the last ready-made pouch both ways; lock order)"
