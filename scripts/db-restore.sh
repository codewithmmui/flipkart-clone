#!/usr/bin/env bash
# Restores a backup made by db-backup.sh into the compose Postgres. DESTRUCTIVE: asks first.
set -euo pipefail
FILE="${1:?usage: scripts/db-restore.sh backups/<file>.sql.gz}"
DB="${POSTGRES_DB:-kartzy_app}"; USER="${POSTGRES_USER:-kartzy}"
read -r -p "This replaces all data in database '$DB'. Type the database name to continue: " ok
[ "$ok" = "$DB" ] || { echo "Aborted."; exit 1; }
docker compose exec -T postgres psql -U "$USER" -d postgres -c "DROP DATABASE IF EXISTS \"$DB\" WITH (FORCE);" -c "CREATE DATABASE \"$DB\";"
gunzip -c "$FILE" | docker compose exec -T postgres psql -U "$USER" -d "$DB" -v ON_ERROR_STOP=1 >/dev/null
echo "Restored $FILE into $DB"
