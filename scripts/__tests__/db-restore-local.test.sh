#!/bin/bash

# Integration check for scripts/db-restore-local.sh against the local dev
# container (npm run db:dev:up). It never touches anything else.
#
#   npm run test:db-restore
#
# 1. A truncated backup must fail and leave the local database unchanged,
#    with no staging database left behind.
# 2. A swap interrupted after renaming the database aside must be recovered.
# 3. A valid backup must replace the local database with the backup contents.

set -euo pipefail

cd "$(dirname "$0")/../.."

if ! command -v docker >/dev/null 2>&1; then
	for dir in "$HOME/.docker/bin" /Applications/Docker.app/Contents/Resources/bin; do
		[ -x "$dir/docker" ] && PATH="$PATH:$dir" && break
	done
fi

CONTAINER_NAME="financieramente-postgres-dev"
DB_USER="financieramente"
DB_NAME="financieramente_dev"
SCRATCH="$(mktemp -d)"
trap 'rm -rf "$SCRATCH"' EXIT

failures=0
pass() { echo "PASS: $1"; }
fail() {
	echo "FAIL: $1" >&2
	failures=$((failures + 1))
}

sql() {
	docker exec "$CONTAINER_NAME" psql -U "$DB_USER" -d "$1" -qAtc "$2"
}

# Fingerprint of the local data: users, applied migrations and roles.
fingerprint() {
	sql "$DB_NAME" "SELECT (SELECT count(*) FROM \"user\") || ':' || (SELECT count(*) FROM _prisma_migrations) || ':' || (SELECT count(*) FROM role);"
}

docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$" ||
	{ echo "Start the local database first: npm run db:dev:up" >&2; exit 1; }

VALID_DUMP="$SCRATCH/financieramente_valid.dump"
TRUNCATED_DUMP="$SCRATCH/financieramente_truncated.dump"
docker exec "$CONTAINER_NAME" pg_dump -Fc -U "$DB_USER" -d "$DB_NAME" >"$VALID_DUMP"
head -c $(($(wc -c <"$VALID_DUMP") / 2)) "$VALID_DUMP" >"$TRUNCATED_DUMP"

BEFORE="$(fingerprint)"

# --- 1. truncated backup keeps the previous database --------------------------
set +e
OUTPUT="$(bash scripts/db-restore-local.sh --yes "$TRUNCATED_DUMP" 2>&1)"
STATUS=$?
set -e

[ "$STATUS" -ne 0 ] && pass "truncated backup exits non-zero" || fail "truncated backup exited 0"
echo "$OUTPUT" | grep -q "was not changed" &&
	pass "truncated backup reports the local database was not changed" ||
	fail "missing 'was not changed' message. Output: $OUTPUT"
AFTER="$(fingerprint)"
[ "$AFTER" = "$BEFORE" ] && pass "local data unchanged ($AFTER)" || fail "local data changed: $BEFORE -> $AFTER"
LEFTOVER="$(sql postgres "SELECT count(*) FROM pg_database WHERE datname IN ('${DB_NAME}_restore', '${DB_NAME}_previous');")"
[ "$LEFTOVER" = "0" ] && pass "no staging database left behind" || fail "staging/previous database left behind"

# --- 2. a swap interrupted after renaming the database aside is recovered -----
sql postgres "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB_NAME}';" >/dev/null
sql postgres "ALTER DATABASE ${DB_NAME} RENAME TO ${DB_NAME}_previous;"
set +e
OUTPUT="$(bash scripts/db-restore-local.sh --yes "$TRUNCATED_DUMP" 2>&1)"
set -e
echo "$OUTPUT" | grep -q "Recovered" && pass "interrupted swap is recovered" || fail "interrupted swap not recovered. Output: $OUTPUT"
[ "$(fingerprint)" = "$BEFORE" ] && pass "recovered data unchanged" || fail "recovered data changed"

# --- 3. valid backup replaces the database ------------------------------------
sql "$DB_NAME" "CREATE TABLE restore_test_marker (id int);"
set +e
OUTPUT="$(bash scripts/db-restore-local.sh --yes "$VALID_DUMP" 2>&1)"
STATUS=$?
set -e

[ "$STATUS" -eq 0 ] && pass "valid backup exits 0" || fail "valid backup exited $STATUS. Output: $OUTPUT"
[ "$(fingerprint)" = "$BEFORE" ] && pass "restored data matches the backup" || fail "restored data differs from the backup"
MARKER="$(sql "$DB_NAME" "SELECT count(*) FROM pg_tables WHERE tablename = 'restore_test_marker';")"
[ "$MARKER" = "0" ] && pass "database was replaced by the backup" || {
	fail "database was not replaced (marker table still present)"
	sql "$DB_NAME" "DROP TABLE IF EXISTS restore_test_marker;"
}

echo
if [ "$failures" -gt 0 ]; then
	echo "$failures check(s) failed" >&2
	exit 1
fi
echo "All checks passed"
