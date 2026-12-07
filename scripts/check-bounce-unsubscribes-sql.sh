#!/usr/bin/env bash
# A bounced campaign email turns marketing email off (20261207100000; owner,
# 2026-12-06). Applies every migration to a throwaway local Postgres holding
# Supabase's stand-ins (supabase/tests/supabase-stand-in.sql), with bounces
# recorded just before that migration (bounce-backfill-fixture.sql) so its
# backfill has something to read; runs that migration twice (it must be
# idempotent); then the assertions in
# supabase/tests/email-marketing/assert-bounce-unsubscribes.sql: the backfill
# unsubscribes the bounced and leaves an own unsubscribe and a re-subscribe
# since, a webhook bounce unsubscribes once and never undoes a re-subscribe,
# no box subscribes a bounced address, and a bounce is never counted as a
# campaign's unsubscribe or asked why.
#
#   ./scripts/check-bounce-unsubscribes-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql). Not part of CI.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
TARGET=supabase/migrations/20261207100000_bounce_unsubscribes.sql

DIR="$(mktemp -d)"
chmod 777 "$DIR"
RUN=()
if [ "$(id -u)" = 0 ]; then RUN=(su postgres -c); fi
pg() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
cleanup() { pg "$BIN/pg_ctl -D $DIR/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT

pg "$BIN/initdb -D $DIR/data -A trust -U postgres" >/dev/null
pg "$BIN/pg_ctl -D $DIR/data -l $DIR/log -o '-k $DIR -p 5597 -c listen_addresses=' -w start" >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -h "$DIR" -p 5597 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

"${PSQL[@]}" -f supabase/tests/supabase-stand-in.sql >/dev/null
n=0
for m in $(ls supabase/migrations/*.sql | sort); do
  if [ "$m" = "$TARGET" ]; then
    "${PSQL[@]}" -f supabase/tests/email-marketing/bounce-backfill-fixture.sql >/dev/null
    "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m (pass 1)"; exit 1; }
  fi
  "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  n=$((n + 1))
done
"${PSQL[@]}" -t -A -f supabase/tests/email-marketing/assert-bounce-unsubscribes.sql || { echo "FAIL: assert-bounce-unsubscribes.sql"; exit 1; }
echo "bounce unsubscribes sql ok ($n migrations; $TARGET twice)"
