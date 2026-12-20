#!/usr/bin/env bash
# Customisation: Dropped (20261217140000; PRD results-vs-orders slice 06).
# Applies every migration to a throwaway local Postgres holding Supabase's
# stand-ins (supabase/tests/supabase-stand-in.sql), that migration twice (it
# must be idempotent), then runs every lib/crm check that reads
# CRM_CHECK_DATABASE_URL against it: the SQL drop rule against
# rowDropReason on every combination of the columns it reads, the filter
# against the Results Dropped tab on the same rows, a Customer who paid after
# dropping left out, an unsubscribed one listed and never a campaign
# recipient, and the restated Customer overview's other columns unchanged.
# Then supabase/tests/result-archive/assert-unarchive-on-claim.sql: an
# archived Dropped Result recorded as paid in store leaves the archive when
# its Order claims it (ADR 0069).
#
#   ./scripts/check-dropped-filter-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql). CI's sql job runs it
# (.github/workflows/ci.yml) when the migrations or the drop rule change.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
TARGET=supabase/migrations/20261217140000_customisation_dropped_filter.sql
PORT="${CHECK_PG_PORT:-5598}"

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
  if [ "$m" = "$TARGET" ]; then
    "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m (pass 1)"; exit 1; }
  fi
  "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  n=$((n + 1))
done
echo "applied $n migrations; $TARGET twice"

export CRM_CHECK_DATABASE_URL="postgresql://postgres@/postgres?host=$DIR&port=$PORT"
for check in lib/crm/dropped-filter.check.ts lib/crm/lifecycle-stage.check.ts lib/crm/reach-filters.check.ts lib/crm/purchase-lines.check.ts; do
  node_modules/.bin/tsx "$check"
done
ARCHIVE=supabase/tests/result-archive/assert-unarchive-on-claim.sql
"${PSQL[@]}" -t -A -f "$ARCHIVE" || { echo "FAIL: $ARCHIVE"; exit 1; }
