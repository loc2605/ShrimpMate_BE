#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ShrimpMate Production Deploy & Smoke-Check Script
# Usage: bash deploy.sh [all|backend|web|ai]
# ==============================================================================

TARGET="${1:-all}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ROOT_DIR="$(cd "${DEPLOY_DIR}/../.." && pwd)"
COMPOSE_FILE="${DEPLOY_DIR}/docker-compose.prod.yml"
ENV_FILE="${DEPLOY_DIR}/.env.prod"

if [ ! -f "${ENV_FILE}" ]; then
  echo "ERROR: Missing ${ENV_FILE}. Run setup-vps.sh first or copy .env.prod.example to .env.prod."
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

dc() {
  docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" "$@"
}

pull_repo() {
  local dir="$1"
  if [ -d "${ROOT_DIR}/${dir}/.git" ]; then
    echo "==> Pulling latest main for ${dir}..."
    git -C "${ROOT_DIR}/${dir}" fetch --all --prune
    git -C "${ROOT_DIR}/${dir}" checkout main
    git -C "${ROOT_DIR}/${dir}" pull --ff-only origin main
  fi
}

case "${TARGET}" in
  all)
    pull_repo "ShrimpMate_BE"
    pull_repo "ShrimpMate_AI"
    pull_repo "ShrimpMate_Web"
    echo "==> Building and starting full production stack..."
    dc up -d --build --remove-orphans
    ;;
  backend)
    pull_repo "ShrimpMate_BE"
    echo "==> Rebuilding and rolling out backend..."
    dc up -d --build --no-deps backend
    ;;
  web)
    pull_repo "ShrimpMate_Web"
    echo "==> Rebuilding and rolling out web..."
    dc up -d --build --no-deps web
    ;;
  ai)
    pull_repo "ShrimpMate_AI"
    echo "==> Rebuilding and rolling out ai..."
    dc up -d --build --no-deps ai
    ;;
  *)
    echo "Usage: bash deploy.sh [all|backend|web|ai]"
    exit 1
    ;;
esac

echo "==> Waiting for services to pass healthchecks..."
sleep 10
dc ps

echo "==> Running internal healthchecks..."
dc exec -T ai curl -fsS http://localhost:8000/health
echo ""
dc exec -T backend curl -fsS http://localhost:3000/health
echo ""

echo "==> Running external HTTPS smoke checks..."
curl -fsS -k "https://${API_DOMAIN}/health" || true
echo ""
curl -fsS -I "https://${APP_DOMAIN}" | head -n 5 || true

echo "==> Cleaning up dangling Docker images..."
docker image prune -f >/dev/null 2>&1 || true

echo "==> Deployment (${TARGET}) completed!"
