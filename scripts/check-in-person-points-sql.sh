#!/usr/bin/env bash
# Points on the pay page of an in-person Order (ADR 0066;
# .claude/PRD-in-person-customisation-payment/issues/06-points-on-the-pay-page.md).
# Applies every migration to a throwaway local Postgres holding Supabase's
# stand-ins (supabase/tests/supabase-stand-in.sql), the in-person points
# migration twice (it must be idempotent), then
# supabase/tests/in-person-points/assert-in-person-points.sql: refused before
# the notice's 30 days, by another account, on a shop Order, paid or expired;
# the cap leaves Service fee lines out; two presses at once reserve once;
# removing restores the total and the balance, once; release on cancel once,
# never while the link is live; the sweep leaves a live link alone.
#
#   ./scripts/check-in-person-points-sql.sh
#   TARGET=/path/to/variant.sql ./scripts/check-in-person-points-sql.sh
#
# TARGET runs a variant of the migration in its place (to watch a broken one
# fail). Needs a local Postgres 15+ (initdb, pg_ctl, psql) with dblink. CI
# runs it (.github/workflows/ci.yml, the sql job) when supabase/ changes.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261216140000_in_person_points.sql
TARGET="${TARGET:-$MIGRATION}"
ASSERT=supabase/tests/in-person-points/assert-in-person-points.sql

DIR="$(mktemp -d)"
chmod 777 "$DIR"
cp "$TARGET" "$DIR/target.sql"
chmod 644 "$DIR/target.sql"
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
  if [ "$m" = "$MIGRATION" ]; then
    for pass in 1 2; do
      "${PSQL[@]}" -1 -f "$DIR/target.sql" >/dev/null || { echo "FAIL: $TARGET (pass $pass)"; exit 1; }
    done
  else
    "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  fi
  n=$((n + 1))
done
"${PSQL[@]}" -t -A -f "$ASSERT" || { echo "FAIL: $ASSERT"; exit 1; }
echo "in-person points sql ok ($n migrations; $TARGET twice)"
