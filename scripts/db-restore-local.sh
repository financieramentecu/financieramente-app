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
# It only ever touches the local container below; it wipes its data first.

set -euo pipefail

CONTAINER_NAME="financieramente-postgres-dev"
COMPOSE_FILE="docker/docker-compose.dev.yml"
DB_USER="financieramente"
DB_NAME="financieramente_dev"
LOCAL_URL="postgresql://${DB_USER}:${DB_USER}@localhost:5432/${DB_NAME}"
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
cleanup() {
	if [ -n "$DOWNLOADED_FILE" ] && [ -f "$DOWNLOADED_FILE" ]; then
		rm -f "$DOWNLOADED_FILE"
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
echo -e "${YELLOW}This DELETES all data in the local database '${DB_NAME}' (container ${CONTAINER_NAME}).${NC}"
if [ "$ASSUME_YES" != true ]; then
	read -r -p "Continue? [y/N] " answer
	[[ "$answer" =~ ^[yYsS]$ ]] || fail "Cancelled."
fi

info "Recreating local database..."
docker compose -f "$COMPOSE_FILE" down -v >/dev/null 2>&1
docker compose -f "$COMPOSE_FILE" up -d --wait >/dev/null 2>&1 || fail "Could not start ${CONTAINER_NAME}."
ok "Empty database ready."

info "Restoring backup (this can take a few minutes)..."
docker exec -i "$CONTAINER_NAME" \
	pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner --no-acl --exit-on-error \
	<"$DUMP_FILE" || fail "pg_restore failed."
ok "Backup restored."

info "Applying migrations newer than the backup..."
DATABASE_URL="$LOCAL_URL" DIRECT_URL="$LOCAL_URL" npx prisma migrate deploy 2>&1 | tail -1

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
