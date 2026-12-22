#!/usr/bin/env bash
# What a Neck support is made of (ADR 0075): every migration applied to a
# throwaway local Postgres holding Supabase's stand-ins
# (supabase/tests/supabase-stand-in.sql), with a Filling Template and a Result
# written just before 20261222120000_neck_support_made_of.sql, which then runs
# twice (it must be idempotent). Then
# supabase/tests/neck-support-made-of/assert-made-of.sql: the old rows read null.
#
#   ./scripts/check-neck-support-made-of-sql.sh
#   TARGET=/path/to/variant.sql ./scripts/check-neck-support-made-of-sql.sh
#
# TARGET runs a variant of the migration in its place (to watch a broken one
# fail). Needs a local Postgres 15+ (initdb, pg_ctl, psql). Not part of CI.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261222120000_neck_support_made_of.sql
TARGET="${TARGET:-$MIGRATION}"
BEFORE=supabase/tests/neck-support-made-of/before.sql
ASSERT=supabase/tests/neck-support-made-of/assert-made-of.sql

DIR="$(mktemp -d)"
chmod 777 "$DIR"
RUN=()
if [ "$(id -u)" = 0 ]; then RUN=(su postgres -c); fi
pg() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
cleanup() { pg "$BIN/pg_ctl -D $DIR/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT

pg "$BIN/initdb -D $DIR/data -A trust -U postgres" >/dev/null
pg "$BIN/pg_ctl -D $DIR/data -l $DIR/log -o '-k $DIR -p 5593 -c listen_addresses=' -w start" >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -h "$DIR" -p 5593 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

"${PSQL[@]}" -f supabase/tests/supabase-stand-in.sql >/dev/null
n=0
for m in $(ls supabase/migrations/*.sql | sort); do
  if [ "$m" = "$MIGRATION" ]; then
    "${PSQL[@]}" -f "$BEFORE" >/dev/null || { echo "FAIL: $BEFORE"; exit 1; }
    for pass in 1 2; do
      "${PSQL[@]}" -1 -f "$TARGET" >/dev/null || { echo "FAIL: $TARGET (pass $pass)"; exit 1; }
      echo "ok: $TARGET (pass $pass)"
    done
  else
    "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  fi
  n=$((n + 1))
done
"${PSQL[@]}" -t -A -f "$ASSERT" || { echo "FAIL: $ASSERT"; exit 1; }
echo "neck support made of sql ok ($n migrations; $TARGET twice)"
