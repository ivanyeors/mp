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
# role can reach any of it. Then the audit (scripts/star-catch-audit.ts) reads
# one honest round played by the simulation, one of a sim version the code no
# longer has, and the honest one again after its total is raised by 10 by
# hand, and must name exactly that one. Last, six finishes of one round at
# once, with three different tap lists, give exactly one `finished`, and two
# Customers claiming one guest key at once move its rounds once.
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

# The audit: rounds started and finished through the functions, with taps the
# simulation played on the seed the database drew. They are stored as the sim
# version of the code that plays the taps, so the audit replays them with it.
SIM="$(pnpm exec tsx supabase/tests/star-catch/honest-run.ts --sim)"
[[ "$SIM" =~ ^[0-9]+$ ]] || { echo "FAIL: honest-run.ts --sim printed '$SIM'"; exit 1; }
finished_rows() { "${PSQL[@]}" -t -A -c "select count(*) from star_catch_runs where status = 'finished'"; }
[ "$(finished_rows)" = 0 ] || { echo "FAIL: the audit step expects no finished rounds left by the asserts"; exit 1; }
honest_round() {
  local email="$1" field="$2" run seed json reason
  run="$("${PSQL[@]}" -t -A -c "
    insert into customers (email, first_name, last_name) values ('$email', 'Audit', 'Ed');
    select run_id from star_catch_start((select id from customers where email = '$email'), null, '$field', $SIM, 128000);" | tail -1)"
  "${PSQL[@]}" -c "update star_catch_runs set started_at = now() - interval '61 seconds' where id = '$run'"
  seed="$("${PSQL[@]}" -t -A -c "select seed from star_catch_runs where id = '$run'")"
  json="$(pnpm exec tsx supabase/tests/star-catch/honest-run.ts "$seed" "$field")"
  stored="$("${PSQL[@]}" -t -A -c "select sim_version from star_catch_runs where id = '$run'")"
  played="$(printf '%s' "$json" | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>console.log(JSON.parse(s).sim))')"
  [ "$stored" = "$played" ] || { echo "FAIL: the round is stored as sim $stored but its taps were played by sim $played"; exit 1; }
  reason="$("${PSQL[@]}" -t -A -v run="$run" -v j="$json" <<'SQL'
select reason from star_catch_finish(:'run', (select customer_id from star_catch_runs where id = :'run'), null,
  (:'j')::jsonb -> 'taps', 250, ((:'j')::jsonb ->> 'score')::integer, (:'j')::jsonb -> 'stats', 0);
SQL
)"
  [ "$reason" = finished ] || { echo "FAIL: an honest round did not finish ($reason)"; exit 1; }
  echo "$run"
}
export_runs() {
  "${PSQL[@]}" -t -A -c "
    select coalesce(json_agg(json_build_object('id', id, 'sim_version', sim_version, 'field', field, 'seed', seed, 'taps', taps,
                                               'taps_sha256', taps_sha256, 'score', score, 'stats', stats) order by id), '[]')
      from star_catch_runs where status = 'finished'" >"$DIR/runs.json"
}
honest="$(honest_round audit-honest@sc.test wide)"
tampered="$(honest_round audit-tampered@sc.test tall)"
retired="$(honest_round audit-retired@sc.test wide)"
"${PSQL[@]}" -c "update star_catch_runs set sim_version = 99 where id = '$retired'"
export_runs
clean_out="$(pnpm exec tsx scripts/star-catch-audit.ts --from-json "$DIR/runs.json")" \
  || { echo "FAIL: the audit flagged honest rounds: $clean_out"; exit 1; }
"${PSQL[@]}" -c "update star_catch_runs set score = score + 10 where id = '$tampered'"
export_runs
set +e
audit_out="$(pnpm exec tsx scripts/star-catch-audit.ts --from-json "$DIR/runs.json")"
audit_status=$?
set -e
flagged="$(printf '%s\n' "$audit_out" | grep '^mismatch ' || true)"
if [ "$audit_status" != 1 ] || [ "$(printf '%s\n' "$flagged" | grep -c .)" != 1 ] || [[ "$flagged" != "mismatch $tampered: score stored "* ]]; then
  echo "FAIL: the audit should name exactly $tampered (exit $audit_status): $audit_out"
  exit 1
fi
if printf '%s' "$audit_out" | grep -q -e "$honest" -e "$retired" -e '@' -e '\['; then
  echo "FAIL: the audit printed more than the tampered run id: $audit_out"
  exit 1
fi
printf '%s\n' "$clean_out" | sed 's/^/audit before: /'
printf '%s\n' "$audit_out" | sed 's/^/audit after:  /'
"${PSQL[@]}" -c "delete from star_catch_runs where id in ('$honest', '$tampered', '$retired')"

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
  "${PSQL[@]}" -t -A -c "select reason from star_catch_finish('$run', '$owner', null, '$taps', 250, 10, '{\"score\": 10}', 0)" \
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

# Two Customers claim one guest key at once: a third session holds the guest's
# round while both claims queue behind it.
guest="$(printf 'claim-race' | sha256sum | cut -c1-64)"
"${PSQL[@]}" -c "
  insert into customers (email, first_name, last_name) values ('claim-a@sc.test', 'Claim', 'A'), ('claim-b@sc.test', 'Claim', 'B');
  insert into star_catch_runs (guest_key_hash, sim_version, field, seed, started_at, deadline_at, status, finished_at, taps, taps_sha256, score, stats)
  values ('$guest', 1, 'wide', 7, now() - interval '70 seconds', now() + interval '58 seconds', 'finished', now() - interval '5 seconds',
          '[]', encode(sha256(convert_to('[]', 'UTF8')), 'hex'), 0, '{\"score\": 0}')" >/dev/null
"${PSQL[@]}" -c "begin; select 1 from star_catch_runs where guest_key_hash = '$guest' for update; select pg_sleep(1.5); commit;" >/dev/null &
holder=$!
sleep 0.3
for who in a b; do
  "${PSQL[@]}" -t -A -c "select moved from star_catch_claim((select id from customers where email = 'claim-$who@sc.test'), '$guest')" \
    >"$DIR/claim.$who" &
  pids+=($!)
done
wait
moved="$(cat "$DIR"/claim.a "$DIR"/claim.b | sort | paste -sd' ')"
[ "$moved" = "0 1" ] || { echo "FAIL: two claims of one guest key at once moved $moved (want 0 and 1)"; exit 1; }
owners="$("${PSQL[@]}" -t -A -c "select count(*) from star_catch_runs where guest_key_hash is null and customer_id in
  (select id from customers where email in ('claim-a@sc.test', 'claim-b@sc.test'))")"
[ "$owners" = 1 ] || { echo "FAIL: the raced guest round is not one Customer's"; exit 1; }
echo "claim race ok: moved $moved"
echo "star catch sql ok (the migration run twice; $asserts assert files; the audit names the one tampered round; six finishes at once; two claims at once)"
