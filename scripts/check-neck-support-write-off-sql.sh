#!/usr/bin/env bash
# Writing off the Neck support counts (ADR 0075; slice 10 part B of
# .claude/PRD-neck-support-filling-choice). Every migration applied to a
# throwaway local Postgres holding Supabase's stand-ins
# (supabase/tests/supabase-stand-in.sql). 20261222130000 runs first with no
# neck supports in the database, where it must add nothing. Then
# supabase/tests/neck-support-write-off/seed.sql, a database like live; the
# read-only list in the migration's header, run as written there; and the
# migration twice more, with
# assert-written-off.sql after each: only the neck supports go to zero, one row
# each, and no other table changes.
#
#   ./scripts/check-neck-support-write-off-sql.sh
#   TARGET=/path/to/variant.sql ./scripts/check-neck-support-write-off-sql.sh
#
# TARGET runs a variant of the migration in its place (to watch a broken one
# fail). Needs a local Postgres 15+ (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261222130000_neck_support_counts_written_off.sql
TARGET="${TARGET:-$MIGRATION}"
TESTS=supabase/tests/neck-support-write-off
PORT=5604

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
rows="$("${PSQL[@]}" -t -A -c 'select count(*) from public.inventory_transactions')"
[ "$rows" = 0 ] || { echo "FAIL: $rows stock rows on a database with no neck supports"; exit 1; }
echo "ok: $n migrations; nothing written with no neck supports"

"${PSQL[@]}" -1 -f "$TESTS/seed.sql" >/dev/null || { echo "FAIL: $TESTS/seed.sql"; exit 1; }
"${PSQL[@]}" -1 -f "$TESTS/snapshot.sql" >/dev/null || { echo "FAIL: $TESTS/snapshot.sql"; exit 1; }

# The list the owner is shown, run as it is written in the migration.
query="$(sed -n '/^-- BEFORE QUERY$/,/^-- END BEFORE QUERY$/p' "$MIGRATION" | sed -e '1d;$d' -e 's/^-- *//')"
"${PSQL[@]}" -c "$query"
# id|size|on_hand|value. The four like live make 1,920; the oversold one (-30) and the retired one (20) make it 1,910.
got="$("${PSQL[@]}" -t -A -c "select string_agg(concat_ws('|', id, size, on_hand, trim_scale(value_at_cost)), ' ') || ' = ' || trim_scale(max(total_value_at_cost)) from (${query%;}) q")"
want='900066|XS|10|30 900061|S|1|10 900071|S|-3|-30 900062|M|92|920 900063|L|96|960 900070|M|5|20 = 1910'
[ "$got" = "$want" ] || { echo "FAIL: the before query"; echo " got: $got"; echo "want: $want"; exit 1; }
echo "ok: the before query"

for pass in 1 2; do
  "${PSQL[@]}" -1 -f "$TARGET" >/dev/null || { echo "FAIL: $TARGET (pass $pass)"; exit 1; }
  "${PSQL[@]}" -f "$TESTS/assert-written-off.sql" >/dev/null || { echo "FAIL: $TESTS/assert-written-off.sql (pass $pass)"; exit 1; }
  echo "ok: $TARGET (pass $pass)"
done
echo "neck support write-off sql ok"
