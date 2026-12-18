#!/usr/bin/env bash
# Unlink a Result linked by mistake (ADR 0051 (k);
# .claude/PRD-customer-account-view/issues/02-unlink-result.md): in one
# transaction the Result goes back as it was, its Order moves to the earlier
# email's Customer (phone and address kept), and the account loses exactly the
# Points that Order earned it, released or still pending, with the named units;
# spent points stay spent and nothing goes to the new Customer. Refused while the
# Result's Order is being made, when it changed since Staff saw it, and for an
# Order a return, readjustment, review or review request ties to the account.
# Applies every migration to a throwaway local Postgres holding Supabase's
# stand-ins (supabase/tests/supabase-stand-in.sql), the unlink migration twice
# (it must be idempotent), then supabase/tests/result-unlink/assert-unlink-order.sql.
#
#   ./scripts/check-result-unlink-sql.sh
#   TARGET=/path/to/variant.sql ./scripts/check-result-unlink-sql.sh
#
# TARGET runs a variant of the migration in its place (to watch a broken one
# fail). Needs a local Postgres 15+ (initdb, pg_ctl, psql). CI runs it
# (.github/workflows/ci.yml, the sql job) when supabase/ changes.
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
MIGRATION=supabase/migrations/20261218203000_result_unlink_order.sql
TARGET="${TARGET:-$MIGRATION}"
ASSERT=supabase/tests/result-unlink/assert-unlink-order.sql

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
pg "$BIN/pg_ctl -D $DIR/data -l $DIR/log -o '-k $DIR -p 5595 -c listen_addresses=' -w start" >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
PSQL=(psql -h "$DIR" -p 5595 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)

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
echo "result unlink sql ok ($n migrations; $TARGET twice)"
