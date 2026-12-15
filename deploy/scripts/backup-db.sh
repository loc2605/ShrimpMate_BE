#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Daily PostgreSQL / TimescaleDB Backup Script (14-day retention)
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ROOT_DIR="$(cd "${DEPLOY_DIR}/../.." && pwd)"
BACKUP_DIR="${ROOT_DIR}/backups"
COMPOSE_FILE="${DEPLOY_DIR}/docker-compose.prod.yml"
ENV_FILE="${DEPLOY_DIR}/.env.prod"

if [ ! -f "${ENV_FILE}" ]; then
  echo "ERROR: Missing ${ENV_FILE}"
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

mkdir -p "${BACKUP_DIR}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/shrimpmate_${TIMESTAMP}.sql.gz"

echo "[$(date -Iseconds)] Starting PostgreSQL backup -> ${OUT_FILE}"
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" exec -T postgres \
  pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --clean --if-exists | gzip > "${OUT_FILE}"

# Keep last 14 days of backups
find "${BACKUP_DIR}" -type f -name "shrimpmate_*.sql.gz" -mtime +14 -delete
echo "[$(date -Iseconds)] Backup completed successfully ($(du -h "${OUT_FILE}" | cut -f1))."
