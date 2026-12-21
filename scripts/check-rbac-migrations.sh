#!/usr/bin/env bash
# Runs the Users & permissions migrations (PRD users-permissions-rbac) against a
# throwaway local Postgres seeded like production, twice (they must be
# idempotent), then the per-slice assertions in supabase/tests/rbac/. Then the
# View/Edit day-one migration (PRD permissions-view-edit slice 02), twice, on
# the live-shaped custom roles plus one role per page, checked against the
# keys supabase/tests/rbac/view-edit-fixture.ts derives from the catalog. Then,
# once its file exists, the Media View migration (slice 08, applied after
# promote), twice.
#
#   ./scripts/check-rbac-migrations.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql) and node_modules (tsx).
# Not part of CI.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
# Every migration of the initiative, in order (they are all timestamped 2026-10-04 1x:00).
MIGRATIONS=(supabase/migrations/202610041[0-9]0000_*.sql)
ASSERTS=(supabase/tests/rbac/assert-*.sql)

DIR="$(mktemp -d)"
chmod 777 "$DIR"
RUN=()
if [ "$(id -u)" = 0 ]; then RUN=(su postgres -c); fi
pg() { if [ ${#RUN[@]} -gt 0 ]; then "${RUN[@]}" "$*"; else bash -c "$*"; fi; }
cleanup() { pg "$BIN/pg_ctl -D $DIR/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT

pg "$BIN/initdb -D $DIR/data -A trust -U postgres" >/dev/null
pg "$BIN/pg_ctl -D $DIR/data -l $DIR/log -o '-k $DIR -p 5599 -c listen_addresses=' -w start" >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -h "$DIR" -p 5599 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

"${PSQL[@]}" -f supabase/tests/rbac/fixture.sql >/dev/null
for pass in 1 2; do
  for m in "${MIGRATIONS[@]}"; do
    "${PSQL[@]}" -f "$m" >/dev/null || { echo "FAIL: $m (pass $pass)"; exit 1; }
  done
done
for a in "${ASSERTS[@]}"; do
  "${PSQL[@]}" -t -A -f "$a" || { echo "FAIL: $a"; exit 1; }
done
echo "rbac migrations ok (${#MIGRATIONS[@]} migrations, run twice)"

VIEW_EDIT=supabase/migrations/20261221160000_view_edit_keys.sql
"${PSQL[@]}" -f supabase/tests/rbac/view-edit-roles.sql >/dev/null
node_modules/.bin/tsx supabase/tests/rbac/view-edit-fixture.ts | "${PSQL[@]}" >/dev/null
"${PSQL[@]}" -c "create table rbac_before as select key, grants_all, permissions from admin_roles"
"${PSQL[@]}" -f "$VIEW_EDIT" >/dev/null || { echo "FAIL: $VIEW_EDIT (pass 1)"; exit 1; }
"${PSQL[@]}" -c "create table rbac_after_one as select key, permissions, updated_at from admin_roles"
"${PSQL[@]}" -f "$VIEW_EDIT" >/dev/null || { echo "FAIL: $VIEW_EDIT (pass 2)"; exit 1; }
"${PSQL[@]}" -t -A -f supabase/tests/rbac/view-edit-assert.sql || { echo "FAIL: supabase/tests/rbac/view-edit-assert.sql"; exit 1; }

MEDIA_VIEWS=(supabase/migrations/*_media_view_for_inventory_and_configure.sql)
if [ ${#MEDIA_VIEWS[@]} -gt 1 ]; then echo "FAIL: more than one media view migration: ${MEDIA_VIEWS[*]}"; exit 1; fi
MEDIA_VIEW="${MEDIA_VIEWS[0]}"
if [ -f "$MEDIA_VIEW" ]; then
  echo "media view migration: $MEDIA_VIEW"
  "${PSQL[@]}" -f supabase/tests/rbac/media-view-roles.sql >/dev/null
  "${PSQL[@]}" -c "create table rbac_before_media as select key, grants_all, permissions from admin_roles"
  "${PSQL[@]}" -f "$MEDIA_VIEW" >/dev/null || { echo "FAIL: $MEDIA_VIEW (pass 1)"; exit 1; }
  "${PSQL[@]}" -c "create table rbac_after_media_one as select key, permissions, updated_at from admin_roles"
  "${PSQL[@]}" -f "$MEDIA_VIEW" >/dev/null || { echo "FAIL: $MEDIA_VIEW (pass 2)"; exit 1; }
  "${PSQL[@]}" -t -A -f supabase/tests/rbac/media-view-assert.sql || { echo "FAIL: supabase/tests/rbac/media-view-assert.sql"; exit 1; }
else
  echo "media view migration not added yet: skipped"
fi
