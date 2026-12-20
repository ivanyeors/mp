#!/usr/bin/env bash
# Runs the Star catch migration (ADR 0071; .claude/PRD-star-catch) against a
# throwaway local Postgres holding a stand-in for the parts of the live schema
# it touches, twice (it must be idempotent), then the assertions in
# supabase/tests/star-catch/: a round has one owner and at most three are
# open, only its owner can finish it, once, never past its deadline or ahead
# of the database clock, a repeat with the same taps gets the stored result;
# the leaderboard is each listed Customer's best eligible round, without
# hidden, blocked or nameless Customers; a guest's rounds move to one
# Customer once; the sweep keeps what ADR 0071 says; and only the service
# role can reach any of it. Last, six finishes of one round at once, with
# three different tap lists, give exactly one `finished`.
#
#   ./scripts/check-star-catch-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261221100000_star_catch.sql
TESTS=supabase/tests/star-catch
PORT=5601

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

"${PSQL[@]}" -f "$TESTS/fixture.sql" >/dev/null
for pass in 1 2; do
  "${PSQL[@]}" -1 -f "$MIGRATION" >/dev/null || { echo "FAIL: $MIGRATION (pass $pass)"; exit 1; }
done
asserts=0
for a in "$TESTS"/assert-*.sql; do
  "${PSQL[@]}" -t -A -f "$a" || { echo "FAIL: $a"; exit 1; }
  asserts=$((asserts + 1))
done

# The race: a seventh session holds the round's row while six finishes queue
# behind it, two with each of three tap lists; then it lets go.
run="$("${PSQL[@]}" -t -A -c "
  insert into customers (email, first_name, last_name) values ('race@sc.test', 'Race', 'Er');
  select run_id from star_catch_start((select id from customers where email = 'race@sc.test'), null, 'wide', 1, 128000);" | tail -1)"
"${PSQL[@]}" -c "update star_catch_runs set started_at = now() - interval '61 seconds' where id = '$run'"
owner="$("${PSQL[@]}" -t -A -c "select customer_id from star_catch_runs where id = '$run'")"
"${PSQL[@]}" -c "begin; select 1 from star_catch_runs where id = '$run' for update; select pg_sleep(1.5); commit;" >/dev/null &
holder=$!
sleep 0.3
pids=()
for i in 0 1 2 3 4 5; do
  taps="[$((1000 + (i % 3) * 100)), 400, 300]"
  "${PSQL[@]}" -t -A -c "select reason from star_catch_finish('$run', '$owner', null, '$taps', 1200, 250, 10, '{\"score\": 10}', 0)" \
    >"$DIR/race.$i" &
  pids+=($!)
done
for p in "${pids[@]}"; do wait "$p"; done
wait "$holder"
reasons="$(cat "$DIR"/race.* | sort | uniq -c | awk '{print $2 "=" $1}' | paste -sd' ')"
finished="$(cat "$DIR"/race.* | grep -c '^finished$' || true)"
replayed="$(cat "$DIR"/race.* | grep -c '^replayed$' || true)"
gone="$(cat "$DIR"/race.* | grep -c '^gone$' || true)"
if [ "$finished" != 1 ] || [ "$replayed" != 1 ] || [ "$gone" != 4 ]; then
  echo "FAIL: six finishes at once gave $reasons (want finished=1 replayed=1 gone=4)"
  exit 1
fi
stored="$("${PSQL[@]}" -t -A -c "select count(*) from star_catch_runs where id = '$run' and status = 'finished'")"
[ "$stored" = 1 ] || { echo "FAIL: the raced round is not finished once"; exit 1; }
echo "race ok: $reasons"
echo "star catch sql ok (the migration run twice; $asserts assert files; six finishes at once)"
