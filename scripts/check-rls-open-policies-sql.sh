#!/usr/bin/env bash
# The client roles (anon: the public key; authenticated: a signed-in customer
# or Staff member) can do only what the site does with them
# (20261219103000_authenticated_least_privilege.sql). Applies every
# migration to a throwaway local Postgres holding Supabase's stand-ins,
# default privileges included (supabase/tests/supabase-stand-in.sql), that
# one twice (it must be idempotent) and just after policies made outside the
# migrations (supabase/tests/rls-open-policies/live-drift.sql), loads
# supabase/tests/rls-open-policies/fixture.sql, then the assertions there:
#   - no policy lets anon or authenticated in with a bare `true`, apart from
#     a short list of public-read catalog tables; RLS is on everywhere; no
#     SECURITY DEFINER function is open to them beyond the policy helpers;
#   - neither role can write any table but the customer's own addresses, the
#     customer, order, money and review tables by name, and a new table
#     starts that way;
#   - as customer A and as anon, reading and changing another customer's
#     rows, orders, coupons, reviews and prices is refused and changes
#     nothing;
#   - a customer still reads their own row, orders and addresses, Staff read
#     what the Admin Panel reads through the browser client, and anon reads
#     the catalog.
#
#   ./scripts/check-rls-open-policies-sql.sh
#
# Needs a local Postgres 14+ (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
TESTS=supabase/tests/rls-open-policies
TARGET=supabase/migrations/20261219103000_authenticated_least_privilege.sql
PORT=5594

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
    "${PSQL[@]}" -1 -f "$TESTS/live-drift.sql" >/dev/null
    "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m (pass 1)"; exit 1; }
  fi
  "${PSQL[@]}" -1 -f "$m" >/dev/null || { echo "FAIL: $m"; exit 1; }
  n=$((n + 1))
done
"${PSQL[@]}" -f "$TESTS/fixture.sql" >/dev/null

failed=0
for a in "$TESTS"/assert-*.sql; do
  if "${PSQL[@]}" -t -A -f "$a"; then
    echo "ok: $a"
  else
    echo "FAIL: $a"
    failed=$((failed + 1))
  fi
done
if [ "$failed" -gt 0 ]; then
  echo "rls open policies sql FAILED ($failed assert file(s); $n migrations)"
  exit 1
fi
echo "rls open policies sql ok ($n migrations; $TARGET twice)"
