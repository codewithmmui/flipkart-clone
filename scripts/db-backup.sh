#!/usr/bin/env bash
# Compressed logical backup of the Kartzy database from the docker compose Postgres.
# Usage: scripts/db-backup.sh [output-dir]   (default ./backups; keeps the newest 14)
set -euo pipefail
OUT="${1:-backups}"; mkdir -p "$OUT"
DB="${POSTGRES_DB:-kartzy_app}"; USER="${POSTGRES_USER:-kartzy}"
FILE="$OUT/${DB}-$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
docker compose exec -T postgres pg_dump -U "$USER" -d "$DB" --no-owner --no-privileges | gzip -9 > "$FILE"
chmod 600 "$FILE"
ls -1t "$OUT"/"$DB"-*.sql.gz | tail -n +15 | xargs -r rm --
echo "Backup written: $FILE ($(du -h "$FILE" | cut -f1))"
