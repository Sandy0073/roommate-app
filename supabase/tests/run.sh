#!/usr/bin/env bash
# Runs migrations + the security/finance test-suite on a throw-away local PostgreSQL (needs postgres 14+ binaries).
# Usage: PGBIN=/usr/lib/postgresql/16/bin bash supabase/tests/run.sh
set -euo pipefail
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}; DIR=$(cd "$(dirname "$0")/.." && pwd); D=$(mktemp -d); PORT=${PGPORT:-5599}
RUN=""; [ "$(id -u)" = 0 ] && { chown postgres "$D"; RUN="su postgres -c"; }
x() { if [ -n "$RUN" ]; then su postgres -c "$*"; else bash -c "$*"; fi; }
x "$PGBIN/initdb -D $D -U postgres --auth=trust >/dev/null"
x "$PGBIN/pg_ctl -D $D -o '-p $PORT -k /tmp' -l $D/log -w start >/dev/null"
trap 'x "$PGBIN/pg_ctl -D $D stop -m immediate >/dev/null" || true; rm -rf "$D"' EXIT
P="psql -h /tmp -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "create database rm" ; P="$P -d rm"
$P -f "$DIR/tests/shim.sql" 2>/dev/null
for f in "$DIR"/migrations/*.sql; do $P -f "$f"; done
$P -f "$DIR/tests/rls_and_money.sql" | tee /dev/stderr | tail -3 | grep -q ' 0$' && echo "ALL DATABASE TESTS PASSED" || { echo "FAILURES"; exit 1; }
