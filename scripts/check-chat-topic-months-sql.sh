#!/usr/bin/env bash
# Monthly Chat topic and Flag figures of the Website chat
# (PRD-chat-ai-replies slice 17, 20261218170000). Applies every migration to a throwaway local Postgres
# holding Supabase's stand-ins (supabase/tests/supabase-stand-in.sql), with
# Supabase's default grant of every new table and function to anon,
# authenticated and service_role, runs that migration a second time (it must be idempotent),
# then supabase/tests/chat-ai-replies/assert-17-topic-months.sql.
#
#   ./scripts/check-chat-topic-months-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql). CI runs it
# (.github/workflows/ci.yml, the sql job) when supabase/ changes.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
TARGET=supabase/migrations/20261218170000_support_chat_topic_months.sql
PORT=5617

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
"${PSQL[@]}" -c "alter default privileges in schema public grant all on functions to anon, authenticated, service_role" >/dev/null
n=0
for m in $(ls supabase/migrations/*.sql | sort); do
  "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  n=$((n + 1))
done
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || { echo "FAIL: $TARGET (second run)"; exit 1; }
"${PSQL[@]}" -t -A -f supabase/tests/chat-ai-replies/assert-17-topic-months.sql \
  | grep -v '^$' | tail -1 || { echo "FAIL: assert-17-topic-months.sql"; exit 1; }
echo "chat topic months sql ok ($n migrations; $TARGET twice)"
