#!/usr/bin/env bash
# The ten Default Filling Templates of the owner's material chart
# (20261222100000_material_chart_default_fillings.sql). Applies every
# migration to a throwaway local Postgres holding Supabase's stand-ins
# (supabase/tests/supabase-stand-in.sql), where that one finds none of its
# items and must do nothing, loads the live rows it depends on
# (supabase/tests/material-chart/fixture.sql), then:
#   - an item, card or base filling missing stops it, with nothing written;
#   - run once, supabase/tests/material-chart/assert.sql holds, and every
#     other template (Type-8, Type-11, both Type-12), old item and price is
#     byte-identical;
#   - run again, not one row changes, updated_at and row versions included,
#     neither straight away nor after Staff edited the recipes
#     (supabase/tests/material-chart/staff-edits.sql);
#   - one of its templates made by hand beforehand stops it;
#   - a new item Staff added first gets its base's price only if it has none.
#
#   ./scripts/check-material-chart-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
TARGET=supabase/migrations/20261222100000_material_chart_default_fillings.sql
TESTS=supabase/tests/material-chart
PORT="${CHECK_PG_PORT:-5604}"

DIR="$(mktemp -d)"
chmod 777 "$DIR"
RUN=()
if [ "$(id -u)" = 0 ]; then RUN=(su postgres -c); fi
pg() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
cleanup() { pg "$BIN/pg_ctl -D $DIR/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT

pg "$BIN/initdb -D $DIR/data -A trust -U postgres" >/dev/null
pg "$BIN/pg_ctl -D $DIR/data -l $DIR/log -o '-k $DIR -p $PORT -c listen_addresses=' -w start" >/dev/null
export PGOPTIONS="-c client_min_messages=error"
PSQL=(psql -h "$DIR" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X -t -A)
fail() { echo "FAIL: $*"; exit 1; }

"${PSQL[@]}" -f supabase/tests/supabase-stand-in.sql >/dev/null
n=0
for m in $(ls supabase/migrations/*.sql | sort); do
  "${PSQL[@]}" -1 -f "$m" >/dev/null || fail "$m"
  n=$((n + 1))
done
[ "$("${PSQL[@]}" -c "select count(*) from items where name = '7D'")" = 0 ] || fail "it set something up on a fresh database"
"${PSQL[@]}" -1 -f "$TESTS/fixture.sql" >/dev/null || fail "fixture.sql"

# Every row of every table it may touch, with its row version (xmin).
state() {
  for t in items item_prices bom_templates bom_template_keys bom_template_lines filling_template_placements pillow_products inventory_transactions; do
    "${PSQL[@]}" -c "select '$t', t.xmin, t.* from $t t order by t::text"
  done
}
# The rows that were there and it must leave alone.
untouched() {
  "${PSQL[@]}" -c "select t.xmin, t.* from items t where id <= 200 order by id" \
    -c "select t.xmin, t.* from item_prices t where item_id <= 200 order by item_id" \
    -c "select t.xmin, t.* from bom_templates t where id in (53, 57, 59, 62) order by id" \
    -c "select t.xmin, t.* from bom_template_keys t where template_id in (53, 57, 59, 62) order by template_id, key" \
    -c "select t.xmin, t.* from bom_template_lines t where template_id in (53, 57, 59, 62) order by template_id, item_id" \
    -c "select t.xmin, t.* from filling_template_placements t where template_id in (53, 57, 59, 62) order by t::text"
}

# refuses <what> <sql that breaks it> <expected message>
refuses() {
  "${PSQL[@]}" -c "$2" >/dev/null
  local before; before="$(state)"
  if out="$("${PSQL[@]}" -1 -f "$TARGET" 2>&1)"; then fail "$1: it ran"; fi
  [[ "$out" == *"$3"* ]] || fail "$1: got $out"
  [ "$(state)" = "$before" ] || fail "$1: it left rows behind"
  echo "refused, nothing written: $3"
  "${PSQL[@]}" -1 -f "$TESTS/fixture.sql" >/dev/null
}
refuses "missing item" "update items set is_active = false where name = '6D Fold'" 'expected one active filling item "6D Fold" size S, found 0'
refuses "missing base" "update items set is_active = false where name = '6D+' and size = 'S'" 'expected one active filling "6D+" size S, found 0'
refuses "item twice" "insert into items (category, subtype, name, size) values ('filling', 'x', '6D', 'M')" 'expected one active filling item "6D" size M, found 2'
refuses "missing card" "delete from pillow_products where size = 'XS' and kind = 'premium'" 'expected one active XS premium product card, found 0'

before="$(untouched)"
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || fail "$TARGET (pass 1)"
chart="$(sed -n '/\$chart\$$/,/^\$chart\$;/p' "$TARGET" | sed '1d;$d')"
"${PSQL[@]}" -v chart="$chart" -f "$TESTS/assert.sql" | grep -v '^$' || fail assert.sql
[ "$(untouched)" = "$before" ] || fail "it changed a row it must leave alone"

once="$(state)"
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || fail "$TARGET (pass 2)"
[ "$(state)" = "$once" ] || { diff <(echo "$once") <(state) | head; fail "the second run changed rows"; }

# Staff work on the recipes, then somebody applies it again.
"${PSQL[@]}" -1 -f "$TESTS/staff-edits.sql" >/dev/null || fail "staff-edits.sql"
edited="$(state)"
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || fail "$TARGET (after Staff edits)"
[ "$(state)" = "$edited" ] || { diff <(echo "$edited") <(state) | head -12; fail "applied again, it reset Staff's work"; }
echo "applied again after Staff edits: not one row changed"

# Some of the eight are there, but it never ran: it can't tell whose they are.
"${PSQL[@]}" -1 -f "$TESTS/fixture.sql" >/dev/null
refuses "a hand-made default" "insert into bom_templates (kind, key, name, role) values ('pillow', 'S', 'S - basic - default', 'filling')" '1 of the 8 Filling Templates this makes are already there'

# Staff added two of the new items first: one unpriced, one at their own price.
"${PSQL[@]}" -c "insert into items (category, name, size, alteration_of_item_id, alteration_name) values ('filling', '6D Home', 'S', 67, 'Home'), ('filling', '6D+ Home', 'S', 60, 'Home')" \
  -c "insert into item_prices (item_id, cost_price, msrp) select id, 3, 12 from items where name = '6D+ Home'" >/dev/null
"${PSQL[@]}" -1 -f "$TARGET" >/dev/null || fail "$TARGET (items already added)"
got="$("${PSQL[@]}" -c "select string_agg(i.name || ' ' || coalesce(p.msrp || '/' || p.cost_price, 'no price'), ', ' order by i.name) from items i left join item_prices p on p.item_id = i.id where i.name in ('6D Home', '6D+ Home')")"
[ "$got" = "6D Home 10.00/1.60, 6D+ Home 12.00/3.00" ] || fail "items Staff added first: $got"
echo "items Staff added first: $got"

echo "ok ($n migrations; $TARGET; Type-8, Type-11, both Type-12, old items and prices byte-identical)"
