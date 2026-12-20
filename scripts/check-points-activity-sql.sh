#!/usr/bin/env bash
# Points for care, sleep, visits and reviews (ADR 0070;
# .claude/PRD-account-home/issues/02-points-and-data.md). Applies every
# migration to a throwaway local Postgres holding Supabase's stand-ins
# (supabase/tests/supabase-stand-in.sql), the activity points migration twice
# (it must be idempotent). The views it drops and creates again to grow
# points_settings() must come back exactly as they were: definition, options
# and grants. Then supabase/tests/points-activity/assert-activity.sql: each
# kind pays once (twice, at once, after a delete, a no-show or a second link;
# a whole wash fewer than 300 days, before or after, from one ticked is refused,
# also when the two are ticked at once),
# partners, Points off and an amount of 0 pay nothing while the tick and the
# night are still kept, a review pays only when approved, with its Order, of
# a pillow or bolster that Order holds, the Milestone bonus bar does not move,
# one function writes each kind, and care_starts is filled once with person
# rows only (import date, else earliest fitting, else link), kept on a second
# run, a person row never a delivery, one row per pillow holding only its
# delivery, and only read and added to by the server.
#
#   ./scripts/check-points-activity-sql.sh
#   TARGET=/path/to/variant.sql ./scripts/check-points-activity-sql.sh
#
# TARGET runs a variant of the migration in its place (to watch a broken one
# fail). Needs a local Postgres 15+ (initdb, pg_ctl, psql) with dblink. CI
# runs it (.github/workflows/ci.yml, the sql job) when supabase/ changes.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261219120000_points_activity.sql
TARGET="${TARGET:-$MIGRATION}"
ASSERT=supabase/tests/points-activity/assert-activity.sql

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
pg "$BIN/pg_ctl -D $DIR/data -l $DIR/log -o '-k $DIR -p 5591 -c listen_addresses=' -w start" >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -h "$DIR" -p 5591 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

VIEWS="select c.relname || ' ' || coalesce(array_to_string(c.reloptions, ','), '') || ' ' ||
              coalesce(array_to_string(c.relacl, ','), '') || E'\n' || pg_get_viewdef(c.oid)
         from pg_class c
        where c.relnamespace = 'public'::regnamespace
          and c.relname in ('points_order_candidates', 'points_past_purchase_candidates', 'admin_points_summary')
        order by c.relname"

"${PSQL[@]}" -f supabase/tests/supabase-stand-in.sql >/dev/null
n=0
for m in $(ls supabase/migrations/*.sql | sort); do
  if [ "$m" = "$MIGRATION" ]; then
    BEFORE="$("${PSQL[@]}" -t -A -c "$VIEWS")"
    for pass in 1 2; do
      "${PSQL[@]}" -1 -f "$DIR/target.sql" >/dev/null || { echo "FAIL: $TARGET (pass $pass)"; exit 1; }
    done
    # points_order_candidates selects points_settings().*, so it gains the
    # eight amounts there, and admin_points_summary selects points_ledger.*
    # in a CTE, so it gains activity_key there; no column either view gives
    # changes.
    AFTER="$("${PSQL[@]}" -t -A -c "$VIEWS" | perl -0pe '
      s/,\n\s*points_settings\.(care_sheets|care_case|care_whole|care_month|sleep_night|visit|review|google_review)(?=,?\n)//g;
      s/, care_sheets, care_case, care_whole, care_month, sleep_night, visit, review, google_review\)/)/g;
      s/\n\s*l_1\.activity_key,(?=\n)//g')"
    if [ "$BEFORE" != "$AFTER" ]; then
      echo "FAIL: the points views changed"
      diff <(echo "$BEFORE") <(echo "$AFTER") || true
      exit 1
    fi
    echo "ok: 3 points views identical before and after (definition, options, grants; the eight amounts aside)"
  else
    "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  fi
  n=$((n + 1))
done
"${PSQL[@]}" -t -A -v target="$DIR/target.sql" -f "$ASSERT" || { echo "FAIL: $ASSERT"; exit 1; }
echo "activity points sql ok ($n migrations; $TARGET twice)"
