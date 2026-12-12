#!/bin/bash

# Restore a production backup (pg_dump -Fc, as produced by terraform/scripts/backup-db.sh)
# into the LOCAL development database (docker/docker-compose.dev.yml).
#
# Usage:
#   bash scripts/db-restore-local.sh                 # newest ~/Downloads/financieramente_*.dump
#   bash scripts/db-restore-local.sh path/to/file.dump
#   bash scripts/db-restore-local.sh https://<bucket>.nyc3.digitaloceanspaces.com/backups/db/<file>.dump
#   bash scripts/db-restore-local.sh --yes [file]    # skip the confirmation prompt
#
# It only ever touches the local container below. The backup is restored and
# migrated in a staging database first; the local database is replaced only
# when both steps succeed, so a truncated or broken backup leaves it intact.

set -euo pipefail

CONTAINER_NAME="financieramente-postgres-dev"
COMPOSE_FILE="docker/docker-compose.dev.yml"
DB_USER="financieramente"
DB_NAME="financieramente_dev"
STAGING_DB="${DB_NAME}_restore"
LOCAL_URL="postgresql://${DB_USER}:${DB_USER}@localhost:5432/${DB_NAME}"
STAGING_URL="postgresql://${DB_USER}:${DB_USER}@localhost:5432/${STAGING_DB}"
DOWNLOADS_DIR="$HOME/Downloads"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

info() { echo -e "${BLUE}==>${NC} $1"; }
ok() { echo -e "${GREEN}✓${NC} $1"; }
fail() {
	echo -e "${RED}✗ $1${NC}" >&2
	exit 1
}

ASSUME_YES=false
DUMP_FILE=""
for arg in "$@"; do
	case "$arg" in
	-y | --yes) ASSUME_YES=true ;;
	-h | --help)
		sed -n '3,12p' "$0" | sed 's/^# \{0,1\}//'
		exit 0
		;;
	*) DUMP_FILE="$arg" ;;
	esac
done

cd "$(dirname "$0")/.."

DOWNLOADED_FILE=""
STAGING_CREATED=false
# Runs SQL against the maintenance database, so it works while the target
# databases are being dropped or renamed.
admin_sql() {
	docker exec "$CONTAINER_NAME" psql -U "$DB_USER" -d postgres -v ON_ERROR_STOP=1 -qAtc "$1"
}
cleanup() {
	if [ -n "$DOWNLOADED_FILE" ] && [ -f "$DOWNLOADED_FILE" ]; then
		rm -f "$DOWNLOADED_FILE"
	fi
	if [ "$STAGING_CREATED" = true ]; then
		admin_sql "DROP DATABASE IF EXISTS ${STAGING_DB} WITH (FORCE);" >/dev/null 2>&1 || true
	fi
}
trap cleanup EXIT

# Docker Desktop links its CLI here; terminals opened before installing it lack it in PATH.
if ! command -v docker >/dev/null 2>&1; then
	for dir in "$HOME/.docker/bin" /Applications/Docker.app/Contents/Resources/bin; do
		[ -x "$dir/docker" ] && PATH="$PATH:$dir" && break
	done
fi
command -v docker >/dev/null 2>&1 || fail "docker not found. Open Docker Desktop and try again."
docker info >/dev/null 2>&1 || fail "Docker is not running. Open Docker Desktop and try again."

if [[ "$DUMP_FILE" =~ ^https?:// ]]; then
	DUMP_URL="$DUMP_FILE"
	DOWNLOADED_FILE="$(mktemp "${TMPDIR:-/tmp}/financieramente_restore.XXXXXX")"
	info "Downloading backup..."
	HTTP_CODE="$(curl -sSL --progress-bar -o "$DOWNLOADED_FILE" -w '%{http_code}' "$DUMP_URL")" ||
		fail "Download failed (network error)."
	case "$HTTP_CODE" in
	200) ok "Downloaded." ;;
	403) fail "Access denied (403). The object is private: use a pre-signed link (Spaces → file → Quick Share) or download it from the panel." ;;
	404) fail "Not found (404). Older backups are deleted; only the 2 most recent are kept." ;;
	*) fail "Download failed (HTTP $HTTP_CODE)." ;;
	esac
	DUMP_FILE="$DOWNLOADED_FILE"
fi

if [ -z "$DUMP_FILE" ]; then
	DUMP_FILE="$(ls -t "$DOWNLOADS_DIR"/financieramente_*.dump 2>/dev/null | head -1 || true)"
	[ -n "$DUMP_FILE" ] || fail "No financieramente_*.dump found in $DOWNLOADS_DIR. Pass the file path as an argument."
fi
[ -f "$DUMP_FILE" ] || fail "File not found: $DUMP_FILE"
[ -s "$DUMP_FILE" ] || fail "File is empty: $DUMP_FILE"
# pg_dump custom format starts with the magic bytes "PGDMP".
[ "$(head -c 5 "$DUMP_FILE")" = "PGDMP" ] || fail "Not a pg_dump custom-format file (-Fc): $DUMP_FILE"

echo -e "${YELLOW}Backup:${NC} $DUMP_FILE ($(du -h "$DUMP_FILE" | cut -f1))"
echo -e "${YELLOW}This REPLACES all data in the local database '${DB_NAME}' (container ${CONTAINER_NAME}) once the restore succeeds.${NC}"
if [ "$ASSUME_YES" != true ]; then
	read -r -p "Continue? [y/N] " answer
	[[ "$answer" =~ ^[yYsS]$ ]] || fail "Cancelled."
fi

docker compose -f "$COMPOSE_FILE" up -d --wait >/dev/null 2>&1 || fail "Could not start ${CONTAINER_NAME}."

PREVIOUS_DB="${DB_NAME}_previous"
db_exists() {
	[ "$(admin_sql "SELECT 1 FROM pg_database WHERE datname = '$1';")" = "1" ]
}
# A run interrupted mid-swap leaves the data only under the _previous name:
# put it back instead of ever dropping it.
if ! db_exists "$DB_NAME" && db_exists "$PREVIOUS_DB"; then
	admin_sql "ALTER DATABASE ${PREVIOUS_DB} RENAME TO ${DB_NAME};"
	ok "Recovered '${DB_NAME}' from an interrupted previous restore."
fi

info "Creating staging database ${STAGING_DB}..."
admin_sql "DROP DATABASE IF EXISTS ${STAGING_DB} WITH (FORCE);"
admin_sql "CREATE DATABASE ${STAGING_DB};"
STAGING_CREATED=true

info "Restoring backup into staging (this can take a few minutes)..."
docker exec -i "$CONTAINER_NAME" \
	pg_restore -U "$DB_USER" -d "$STAGING_DB" --no-owner --no-acl --exit-on-error \
	<"$DUMP_FILE" || fail "pg_restore failed. The local database '${DB_NAME}' was not changed."
ok "Backup restored into staging."

info "Applying migrations newer than the backup (staging)..."
if ! MIGRATE_OUTPUT="$(DATABASE_URL="$STAGING_URL" DIRECT_URL="$STAGING_URL" npx prisma migrate deploy 2>&1)"; then
	echo "$MIGRATE_OUTPUT" | tail -15 >&2
	fail "prisma migrate deploy failed. The local database '${DB_NAME}' was not changed."
fi
echo "$MIGRATE_OUTPUT" | tail -1

info "Replacing local database with the restored copy..."
# Rename the current database aside first so it is never dropped before the
# restored copy has taken its name. Open connections (npm run dev) are closed.
admin_sql "DROP DATABASE IF EXISTS ${PREVIOUS_DB} WITH (FORCE);"
if db_exists "$DB_NAME"; then
	admin_sql "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB_NAME}';" >/dev/null
	admin_sql "ALTER DATABASE ${DB_NAME} RENAME TO ${PREVIOUS_DB};" ||
		fail "Could not swap databases (is something still connected?). The local database '${DB_NAME}' was not changed."
fi
if ! admin_sql "ALTER DATABASE ${STAGING_DB} RENAME TO ${DB_NAME};"; then
	if admin_sql "ALTER DATABASE ${PREVIOUS_DB} RENAME TO ${DB_NAME};" >/dev/null 2>&1; then
		fail "Could not swap databases. The local database '${DB_NAME}' was restored to its previous state."
	fi
	fail "Could not swap databases. Your previous data is in '${PREVIOUS_DB}'; the next run puts it back."
fi
STAGING_CREATED=false
admin_sql "DROP DATABASE IF EXISTS ${PREVIOUS_DB} WITH (FORCE);"
ok "Local database replaced."

info "Enabling local admin login..."
DATABASE_URL="$LOCAL_URL" npx tsx scripts/dev-local-admin.ts ||
	echo -e "${YELLOW}Admin login not set. Run: npm run db:dev:admin -- <email> <password>${NC}"

info "Row counts:"
docker exec "$CONTAINER_NAME" psql -U "$DB_USER" -d "$DB_NAME" -Atc \
	"select 'users: ' || count(*) from \"user\" union all select 'businesses: ' || count(*) from business;"

echo
ok "Done. Other users and passwords come from the backup."
echo "   Local admin: admin@financieramentecu.com with SUPER_ADMIN_PASSWORD from .env.local (npm run db:dev:admin to redo it)."
echo "   The backup holds real client data: delete it when you no longer need it."
