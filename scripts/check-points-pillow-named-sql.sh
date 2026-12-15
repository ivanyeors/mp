#!/usr/bin/env bash
# 10 points per pillow or bolster named (ADR 0064;
# .claude/PRD-sleepers/issues/05-points.md). Applies every migration to a
# throwaway local Postgres holding Supabase's stand-ins
# (supabase/tests/supabase-stand-in.sql), the points migration twice (it must
# be idempotent). The views it drops and creates again to grow
# points_settings() must come back exactly as they were: definition, options
# and grants. Then supabase/tests/sleepers/points/assert-pillow-named.sql: once
# per unit (twice, at once, after a remove or a change), Me earns, a Staff or
# carried answer pays nothing until the Customer's own Save, a second order
# pays again, unpaid, returned, refunded, partner and Points-off pay nothing,
# and the Milestone bonus bar does not move.
#
#   ./scripts/check-points-pillow-named-sql.sh
#   TARGET=/path/to/variant.sql ./scripts/check-points-pillow-named-sql.sh
#
# TARGET runs a variant of the migration in its place (to watch a broken one
# fail). Needs a local Postgres 15+ (initdb, pg_ctl, psql) with dblink. Not
# part of CI.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261215120000_points_pillow_named.sql
TARGET="${TARGET:-$MIGRATION}"
ASSERT=supabase/tests/sleepers/points/assert-pillow-named.sql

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
pg "$BIN/pg_ctl -D $DIR/data -l $DIR/log -o '-k $DIR -p 5596 -c listen_addresses=' -w start" >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -h "$DIR" -p 5596 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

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
    # points_order_candidates selects points_settings().* , so it gains the
    # new column there and nowhere else.
    AFTER="$("${PSQL[@]}" -t -A -c "$VIEWS" | perl -0pe 's/,\n\s*points_settings\.name_pillow\n/\n/; s/, name_pillow\)/)/g')"
    if [ "$BEFORE" != "$AFTER" ]; then
      echo "FAIL: the points views changed"
      diff <(echo "$BEFORE") <(echo "$AFTER") || true
      exit 1
    fi
    echo "ok: 3 points views identical before and after (definition, options, grants; name_pillow aside)"
  else
    "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  fi
  n=$((n + 1))
done
"${PSQL[@]}" -t -A -f "$ASSERT" || { echo "FAIL: $ASSERT"; exit 1; }
echo "pillow named points sql ok ($n migrations; $TARGET twice)"
