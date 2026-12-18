#!/usr/bin/env bash
# The Website chat's `ai` sender and Handler (PRD-chat-ai-replies slice 03,
# 20261217160300). Applies every migration to a throwaway local Postgres
# holding Supabase's stand-ins (supabase/tests/supabase-stand-in.sql), runs
# that migration a second time (it must be idempotent), then
# supabase/tests/chat-ai-replies/assert-03-sender.sql.
#
#   ./scripts/check-chat-ai-sender-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql). CI runs it
# (.github/workflows/ci.yml, the sql job) when supabase/ changes.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
TARGET=supabase/migrations/20261217160300_support_chat_ai_sender.sql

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

"${PSQL[@]}" -f supabase/tests/supabase-stand-in.sql >/dev/null
n=0
for m in $(ls supabase/migrations/*.sql | sort); do
  "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  n=$((n + 1))
done
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || { echo "FAIL: $TARGET (second run)"; exit 1; }
"${PSQL[@]}" -t -A -f supabase/tests/chat-ai-replies/assert-03-sender.sql || { echo "FAIL: assert-03-sender.sql"; exit 1; }
echo "chat ai sender sql ok ($n migrations; $TARGET twice)"
