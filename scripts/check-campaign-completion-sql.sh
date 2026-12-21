#!/usr/bin/env bash
# A completed Email campaign sends no more, and its final results are written
# once (ADR 0073; .claude/PRD-campaign-completion). Applies every migration
# to a throwaway local Postgres holding Supabase's stand-ins
# (supabase/tests/supabase-stand-in.sql), runs 20261221150000 twice (it must
# be idempotent), then:
#   - supabase/tests/campaign-completion/assert-completion.sql: only a started
#     campaign completes, once, on the database clock, and keep sending and
#     the holdout go off; archiving a started one completes it; no claim, new
#     or a retry, after completion; the results close 30 days after the last
#     email; final results are written once, after the close, and a later
#     refund or click leaves them as they were;
#   - the campaign assertions this migration redefines objects for (the claim,
#     the rule, the guard, email_campaign_stats), so they still hold;
#   - the race: a completion waits for a claim in flight to commit and is
#     dated after every claim it waited for (a second claim may slip in
#     while it waits), and a
#     claim that starts while a completion is in flight reads
#     `campaign_completed` once it commits.
#
#   ./scripts/check-campaign-completion-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
TARGET=supabase/migrations/20261221150000_campaign_completion.sql
PORT=5603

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
  "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  n=$((n + 1))
done
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || { echo "FAIL: $TARGET (pass 2)"; exit 1; }

for a in \
  supabase/tests/campaign-completion/assert-completion.sql \
  supabase/tests/email-marketing/assert-01-email-campaigns.sql \
  supabase/tests/campaign-audiences/assert-10-keep-sending.sql \
  supabase/tests/campaign-audiences/assert-11-campaign-results.sql; do
  "${PSQL[@]}" -t -A -f "$a" >/dev/null || { echo "FAIL: $a"; exit 1; }
done

# The race, in two sessions.
"${PSQL[@]}" -t -A >/dev/null <<'SQL'
insert into email_campaigns (id, name, subject, body, audience, locked_at) values
  ('cc0c0c0c-0000-4000-8000-000000000001', 'race: claim first', 'S', 'B', 'subscribed', null),
  ('cc0c0c0c-0000-4000-8000-000000000002', 'race: complete first', 'S', 'B', 'subscribed', null);
update email_campaigns set locked_at = now() where id in ('cc0c0c0c-0000-4000-8000-000000000001', 'cc0c0c0c-0000-4000-8000-000000000002');
insert into customers (id, email, marketing_email, marketing_email_source, marketing_email_updated_at) values
  ('cc0c0c0c-0000-4000-8000-0000000000a1', 'race1@assertcc.test', 'subscribed', 'account', now() - interval '200 days'),
  ('cc0c0c0c-0000-4000-8000-0000000000a2', 'race2@assertcc.test', 'subscribed', 'account', now() - interval '200 days'),
  ('cc0c0c0c-0000-4000-8000-0000000000a3', 'race3@assertcc.test', 'subscribed', 'account', now() - interval '200 days');
SQL

# 1. A claim in flight holds the completion until it commits. A second claim
#    that starts while the completion waits may take its share lock first
#    (Postgres does not queue it behind the waiting update): then it commits
#    first too, and the completion is dated after both.
"${PSQL[@]}" -t -A >/dev/null <<'SQL' &
begin;
select send_id from claim_marketing_campaign_send('cc0c0c0c-0000-4000-8000-0000000000a1', 'cc0c0c0c-0000-4000-8000-000000000001', 'w1');
select pg_sleep(2);
commit;
SQL
CLAIM=$!
( sleep 1.5; "${PSQL[@]}" -t -A -c "select coalesce(blocker, 'claimed') from claim_marketing_campaign_send('cc0c0c0c-0000-4000-8000-0000000000a3', 'cc0c0c0c-0000-4000-8000-000000000001', 'w1')" >"$DIR/second-claim" ) &
SECOND=$!
sleep 0.5
start=$(date +%s%N)
"${PSQL[@]}" -t -A -c "update email_campaigns set completed_at = now() where id = 'cc0c0c0c-0000-4000-8000-000000000001'" >/dev/null
waited=$(( ($(date +%s%N) - start) / 1000000 ))
wait "$CLAIM"
wait "$SECOND"
[ "$waited" -ge 1000 ] || { echo "FAIL: the completion did not wait for the claim in flight (${waited} ms)"; exit 1; }
second=$(cat "$DIR/second-claim")
case "$second" in claimed|campaign_completed) ;; *) echo "FAIL: the second claim got '$second'"; exit 1 ;; esac
got=$("${PSQL[@]}" -t -A -c "select count(*) from customer_campaign_sends s join email_campaigns e on e.id = s.campaign_id where s.campaign_id = 'cc0c0c0c-0000-4000-8000-000000000001' and s.sent_at > e.completed_at")
[ "$got" = 0 ] || { echo "FAIL: $got send(s) dated after the completion (the second claim: $second)"; exit 1; }
want=$([ "$second" = claimed ] && echo 2 || echo 1)
got=$("${PSQL[@]}" -t -A -c "select count(*) from customer_campaign_sends where campaign_id = 'cc0c0c0c-0000-4000-8000-000000000001'")
[ "$got" = "$want" ] || { echo "FAIL: the claims before the completion should stand ($got rows, want $want)"; exit 1; }

# 2. A claim that starts while a completion is in flight reads it.
"${PSQL[@]}" -t -A >/dev/null <<'SQL' &
begin;
update email_campaigns set completed_at = now() where id = 'cc0c0c0c-0000-4000-8000-000000000002';
select pg_sleep(2);
commit;
SQL
COMPLETE=$!
sleep 0.5
blocker=$("${PSQL[@]}" -t -A -c "select blocker from claim_marketing_campaign_send('cc0c0c0c-0000-4000-8000-0000000000a2', 'cc0c0c0c-0000-4000-8000-000000000002', 'w1')")
wait "$COMPLETE"
[ "$blocker" = campaign_completed ] || { echo "FAIL: a claim during a completion got '$blocker', not campaign_completed"; exit 1; }

echo "campaign completion sql ok ($n migrations; $TARGET twice; 4 assertion files; the race both ways)"
