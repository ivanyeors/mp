#!/usr/bin/env bash
# The Website chat's AI reply is stored only by insert_ai_reply, and never
# after the team took the chat (PRD-chat-ai-replies slice 06, 20261217180000).
# Applies every migration to a throwaway local Postgres holding Supabase's
# stand-ins (supabase/tests/supabase-stand-in.sql), with Supabase's default
# grant of every new table to anon, authenticated and service_role, runs that
# migration a second time (it must be idempotent) over a stand-in for the
# older seven-argument insert_ai_reply (which it must drop), then every later
# migration again (slice 07 replaces insert_ai_reply with a ten-argument one),
# then supabase/tests/chat-ai-replies/assert-06-ai-reply.sql, which opens two more
# sessions through dblink for the lock race.
#
#   ./scripts/check-chat-ai-reply-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql) with dblink. CI runs it
# (.github/workflows/ci.yml, the sql job) when supabase/ changes.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
TARGET=supabase/migrations/20261217180000_support_chat_ai_replies.sql
PORT=5598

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
"${PSQL[@]}" -c "alter default privileges in schema public grant all on tables to anon, authenticated, service_role" >/dev/null
n=0
for m in $(ls supabase/migrations/*.sql | sort); do
  "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  n=$((n + 1))
done
"${PSQL[@]}" -c "create function public.insert_ai_reply(uuid, bigint, text, text, text, int, int) returns bigint language sql as 'select 1::bigint'; grant execute on function public.insert_ai_reply(uuid, bigint, text, text, text, int, int) to anon" >/dev/null
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || { echo "FAIL: $TARGET (second run, over the seven-argument version)"; exit 1; }
for m in $(ls supabase/migrations/*.sql | sort); do
  [[ "$m" > "$TARGET" ]] || continue
  "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m (after $TARGET ran again)"; exit 1; }
done
"${PSQL[@]}" -t -A -v conn="host=$DIR port=$PORT user=postgres dbname=postgres" -f supabase/tests/chat-ai-replies/assert-06-ai-reply.sql \
  | grep -v '^$' | grep -vx 'OK' | tail -1 || { echo "FAIL: assert-06-ai-reply.sql"; exit 1; }
echo "chat ai reply sql ok ($n migrations; $TARGET twice)"
