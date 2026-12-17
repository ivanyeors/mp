#!/usr/bin/env bash
# A customisation Order earns points as a shop Order does: Pending points once
# paid (Pay, Pay in-store then Mark as paid, or the online hold captured), an
# `earn` entry from release_earned_points() once its return window has closed,
# nothing for a partner. Applies every migration to a throwaway local Postgres
# holding Supabase's stand-ins (supabase/tests/supabase-stand-in.sql), then
# supabase/tests/loyalty-points/assert-customisation-earn.sql.
#
#   ./scripts/check-points-customisation-earn-sql.sh
#
# Needs a local Postgres 15+ (initdb, pg_ctl, psql). CI runs it
# (.github/workflows/ci.yml, the sql job) when supabase/ changes.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
ASSERT=supabase/tests/loyalty-points/assert-customisation-earn.sql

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
"${PSQL[@]}" -t -A -f "$ASSERT" || { echo "FAIL: $ASSERT"; exit 1; }
echo "customisation earn sql ok ($n migrations)"
