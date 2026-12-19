#!/usr/bin/env bash
# Marks on Results a Staff link gave another account's email or phone
# (PRD-customer-account-view slice 01b, 20261218210000). Applies every
# migration to a throwaway local Postgres holding Supabase's stand-ins
# (supabase/tests/supabase-stand-in.sql), that migration a second time (it must
# be idempotent), then supabase/tests/customer-account-view/assert-01b-link-marks.sql,
# which seeds Results, a later hold's Mbolsters and `result.customer_link`
# Audit Log entries in both shapes the route has written, runs the backfill
# twice and checks each mark, that no Result's updated_at or last_moved_at
# moved, and that both triggers that stamp them are on again.
#
#   ./scripts/check-result-link-marks-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
TARGET=supabase/migrations/20261218210000_result_link_marks.sql
PORT="${CHECK_PG_PORT:-5621}"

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
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || { echo "FAIL: $TARGET (second run)"; exit 1; }
"${PSQL[@]}" -t -A -f supabase/tests/customer-account-view/assert-01b-link-marks.sql \
  | grep -v '^$' | tail -1 || { echo "FAIL: assert-01b-link-marks.sql"; exit 1; }
echo "result link marks sql ok ($n migrations; $TARGET twice)"
