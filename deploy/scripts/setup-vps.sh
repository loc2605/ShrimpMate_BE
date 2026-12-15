#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ShrimpMate Google Cloud VPS (Ubuntu 24.04 LTS) One-Shot Bootstrap Script
# Usage: sudo bash setup-vps.sh [optional_vps_ip]
# ==============================================================================

INSTALL_DIR="/opt/shrimpmate"
BE_REPO="https://github.com/loc2605/ShrimpMate_BE.git"
AI_REPO="https://github.com/loc2605/ShrimpMate_AI.git"
WEB_REPO="https://github.com/lanhuong111204/ShrimpMate_Web.git"

if [ "${EUID}" -ne 0 ]; then
  echo "Please run as root: sudo bash setup-vps.sh"
  exit 1
fi

echo "==> [1/7] Updating OS packages and setting timezone (Asia/Ho_Chi_Minh)..."
timedatectl set-timezone Asia/Ho_Chi_Minh || true
apt-get update -y
apt-get install -y ca-certificates curl gnupg git ufw fail2ban openssl

echo "==> [2/7] Creating 2GB swap (if not present)..."
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> [3/7] Installing Docker Engine & Docker Compose plugin..."
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "${VERSION_CODENAME}") stable" | tee /etc/apt/sources.list.d/docker.list > /dev/null
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable docker
systemctl start docker

if [ -n "${SUDO_USER:-}" ]; then
  usermod -aG docker "${SUDO_USER}" || true
fi

echo "==> [4/7] Configuring UFW Firewall (22, 80, 443, 1883) & fail2ban..."
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 1883/tcp
ufw --force enable
systemctl enable fail2ban
systemctl restart fail2ban

echo "==> [5/7] Cloning ShrimpMate repositories into ${INSTALL_DIR}..."
mkdir -p "${INSTALL_DIR}" "${INSTALL_DIR}/backups"
cd "${INSTALL_DIR}"

clone_or_pull() {
  local dir="$1"
  local url="$2"
  if [ -d "${INSTALL_DIR}/${dir}/.git" ]; then
    git -C "${INSTALL_DIR}/${dir}" fetch --all --prune
    git -C "${INSTALL_DIR}/${dir}" checkout main
    git -C "${INSTALL_DIR}/${dir}" pull --ff-only origin main
  else
    git clone -b main "${url}" "${INSTALL_DIR}/${dir}"
  fi
}

clone_or_pull "ShrimpMate_BE" "${BE_REPO}"
clone_or_pull "ShrimpMate_AI" "${AI_REPO}"
clone_or_pull "ShrimpMate_Web" "${WEB_REPO}"

if [ -n "${SUDO_USER:-}" ]; then
  chown -R "${SUDO_USER}:${SUDO_USER}" "${INSTALL_DIR}"
fi

echo "==> [6/7] Generating .env.prod and Mosquitto credentials..."
VPS_IP="${1:-}"
if [ -z "${VPS_IP}" ]; then
  VPS_IP=$(curl -fsSL -H "Metadata-Flavor: Google" http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/access-configs/0/external-ip 2>/dev/null || curl -fsSL https://ifconfig.me || true)
fi
if [ -z "${VPS_IP}" ]; then
  echo "ERROR: Could not auto-detect VPS external IP. Pass it explicitly: sudo bash setup-vps.sh <VPS_IP>"
  exit 1
fi

DEPLOY_DIR="${INSTALL_DIR}/ShrimpMate_BE/deploy"
ENV_FILE="${DEPLOY_DIR}/.env.prod"

if [ ! -f "${ENV_FILE}" ]; then
  DB_PASS=$(openssl rand -hex 16)
  MQTT_BE_PASS=$(openssl rand -hex 16)
  MQTT_ESP_PASS=$(openssl rand -hex 16)
  JWT_SEC=$(openssl rand -hex 32)
  JWT_REF=$(openssl rand -hex 32)
  ADMIN_PASS="Admin@$(openssl rand -hex 6)"
  MGR_PASS="Manager@$(openssl rand -hex 6)"
  FRM_PASS="Farmer@$(openssl rand -hex 6)"

  cat > "${ENV_FILE}" <<EOF
VPS_IP=${VPS_IP}
APP_DOMAIN=app.${VPS_IP}.nip.io
API_DOMAIN=api.${VPS_IP}.nip.io

POSTGRES_USER=shrimpmate
POSTGRES_PASSWORD=${DB_PASS}
POSTGRES_DB=shrimpmate

MQTT_BE_USER=shrimpmate_be
MQTT_BE_PASS=${MQTT_BE_PASS}
MQTT_ESP32_USER=shrimpmate_iot
MQTT_ESP32_PASS=${MQTT_ESP_PASS}

PORT=3000
NODE_ENV=production
JWT_SECRET=${JWT_SEC}
JWT_REFRESH_SECRET=${JWT_REF}
JWT_EXPIRES_IN=1d
JWT_REFRESH_EXPIRES_IN=30d

ENABLE_INITIAL_USER_SEED=true
SEED_ADMIN_EMAIL=admin@shrimpmate.local
SEED_ADMIN_PHONE=0901000001
SEED_ADMIN_PASSWORD=${ADMIN_PASS}
SEED_MANAGER_EMAIL=manager@shrimpmate.local
SEED_MANAGER_PHONE=0901000002
SEED_MANAGER_PASSWORD=${MGR_PASS}
SEED_FARMER_EMAIL=farmer@shrimpmate.local
SEED_FARMER_PHONE=0901000003
SEED_FARMER_PASSWORD=${FRM_PASS}

OTP_EXPIRES_IN_MINUTES=5
OTP_REQUEST_COOLDOWN_SECONDS=60
OTP_MAX_ATTEMPTS=5
ALERT_EMAIL_COOLDOWN_CRITICAL_SECONDS=60
ALERT_EMAIL_COOLDOWN_WARNING_SECONDS=600
FEEDING_RUNNING_TIMEOUT_MINUTES=30
DEVICE_STALE_TIMEOUT_MINUTES=15

SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=noreply@shrimpmate.local

ESMS_API_KEY=
ESMS_SECRET_KEY=
ESMS_BRANDNAME=Baotrixemay
ESMS_SMS_TYPE=2

GCS_BACKUP_BUCKET=
GCS_BACKUP_PREFIX=shrimpmate-db
EOF
  chmod 600 "${ENV_FILE}"
  echo "Generated ${ENV_FILE} for VPS_IP=${VPS_IP}"
else
  echo "Using existing ${ENV_FILE}"
fi

# Generate Mosquitto password file using credentials from .env.prod
set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

MOSQ_CFG_DIR="${INSTALL_DIR}/ShrimpMate_BE/docker/mosquitto/config"
PASSWD_FILE="${MOSQ_CFG_DIR}/passwd"
chmod 755 "${MOSQ_CFG_DIR}"
touch "${PASSWD_FILE}"
docker run --rm -v "${MOSQ_CFG_DIR}:/mosquitto/config" eclipse-mosquitto:2 \
  sh -c "mosquitto_passwd -b -c /mosquitto/config/passwd '${MQTT_BE_USER}' '${MQTT_BE_PASS}' && mosquitto_passwd -b /mosquitto/config/passwd '${MQTT_ESP32_USER}' '${MQTT_ESP_PASS}'"
chown 1883:1883 "${PASSWD_FILE}"
chmod 0700 "${PASSWD_FILE}"

echo "==> [7/7] Registering daily PostgreSQL backup cronjob (02:30 ICT)..."
CRON_CMD="30 2 * * * /bin/bash ${DEPLOY_DIR}/scripts/backup-db.sh >> /var/log/shrimpmate-backup.log 2>&1"
(crontab -l 2>/dev/null | grep -v "backup-db.sh" ; echo "${CRON_CMD}") | crontab -

echo ""
echo "=============================================================================="
echo "VPS SETUP COMPLETE!"
echo "  Web URL : https://${APP_DOMAIN}"
echo "  API URL : https://${API_DOMAIN}"
echo "  MQTT    : ${VPS_IP}:1883 (user=${MQTT_ESP32_USER})"
echo "  Env file: ${ENV_FILE}"
echo ""
echo "Next steps:"
echo "  1. Review/update SMTP, ESMS, and GCS_BACKUP_BUCKET in ${ENV_FILE} if needed."
echo "     (On GCP Ubuntu VMs, gcloud CLI is pre-installed so GCS uploads use the VM Service Account without static keys.)"
echo "  2. Start the full production stack:"
echo "     bash ${DEPLOY_DIR}/scripts/deploy.sh all"
echo "  3. After verifying first login, set ENABLE_INITIAL_USER_SEED=false in ${ENV_FILE}"
echo "     and run: bash ${DEPLOY_DIR}/scripts/deploy.sh backend"
echo "=============================================================================="
