#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Daily PostgreSQL / TimescaleDB Backup Script (Local 14-day retention + GCS)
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
FILENAME="shrimpmate_${TIMESTAMP}.sql.gz"
OUT_FILE="${BACKUP_DIR}/${FILENAME}"

echo "[$(date -Iseconds)] Starting PostgreSQL backup -> ${OUT_FILE}"
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" exec -T postgres \
  pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --clean --if-exists | gzip > "${OUT_FILE}"

# Keep last 14 days of local backups
find "${BACKUP_DIR}" -type f -name "shrimpmate_*.sql.gz" -mtime +14 -delete
echo "[$(date -Iseconds)] Local backup completed ($(du -h "${OUT_FILE}" | cut -f1))."

# Off-site upload to Google Cloud Storage (uses VM Service Account via gcloud/gsutil)
GCS_BUCKET="${GCS_BACKUP_BUCKET:-}"
GCS_PREFIX="${GCS_BACKUP_PREFIX:-shrimpmate-db}"
GCS_PREFIX="${GCS_PREFIX#/}"
GCS_PREFIX="${GCS_PREFIX%/}"

if [ -n "${GCS_BUCKET}" ]; then
  GCS_DEST="gs://${GCS_BUCKET}/${GCS_PREFIX}/${FILENAME}"
  echo "[$(date -Iseconds)] Uploading backup to ${GCS_DEST}..."
  if command -v gcloud >/dev/null 2>&1; then
    gcloud storage cp "${OUT_FILE}" "${GCS_DEST}"
    echo "[$(date -Iseconds)] GCS upload completed via gcloud storage."
  elif command -v gsutil >/dev/null 2>&1; then
    gsutil cp "${OUT_FILE}" "${GCS_DEST}"
    echo "[$(date -Iseconds)] GCS upload completed via gsutil."
  else
    echo "ERROR: GCS_BACKUP_BUCKET is set (${GCS_BUCKET}) but neither gcloud nor gsutil is installed!"
    exit 1
  fi
else
  echo "[$(date -Iseconds)] GCS_BACKUP_BUCKET is empty; skipping off-site GCS upload."
fi
