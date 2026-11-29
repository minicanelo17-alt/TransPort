#!/usr/bin/env bash
set -euo pipefail

echo "========================================================"
echo "  TransPort (TP) · Автоматический запуск публичного сайта"
echo "========================================================"

DOMAIN="${1:-}"

if ! command -v docker >/dev/null 2>&1; then
  echo "-> Устанавливаем Docker..."
  curl -fsSL https://get.docker.com | sh
fi

rand_hex() {
  openssl rand -hex 32
}

if [ ! -f .env.production ]; then
  PG_PASS="$(openssl rand -hex 16)"
  DATA_KEY="$(rand_hex)"
  INDEX_KEY="$(rand_hex)"
  ADMIN_KEY="$(rand_hex)"

  if [ -n "$DOMAIN" ]; then
    CLEAN_DOMAIN="${DOMAIN#https://}"
    CLEAN_DOMAIN="${CLEAN_DOMAIN#http://}"
    CLEAN_DOMAIN="${CLEAN_DOMAIN%/}"
    SITE_ADDR="$CLEAN_DOMAIN"
    PUBLIC_URL="https://$CLEAN_DOMAIN"
  else
    SERVER_IP="$(curl -4 -fsSL https://ifconfig.me || hostname -I | awk '{print $1}')"
    SITE_ADDR=":80"
    PUBLIC_URL="http://$SERVER_IP"
  fi

  cat > .env.production <<EOF
POSTGRES_PASSWORD=$PG_PASS
TRANSPACE_DATA_KEY=$DATA_KEY
TRANSPACE_INDEX_KEY=$INDEX_KEY
PLATFORM_ADMIN_KEY=$ADMIN_KEY
SITE_ADDRESS=$SITE_ADDR
APP_URL=${DOMAIN:+$PUBLIC_URL}
EOF
  chmod 600 .env.production
  echo "-> Секретные ключи сгенерированы и сохранены в .env.production"
else
  echo "-> Используем существующий файл .env.production"
  # shellcheck disable=SC1091
  source .env.production
  if [ "${SITE_ADDRESS:-:80}" = ":80" ]; then
    SERVER_IP="$(curl -4 -fsSL https://ifconfig.me || hostname -I | awk '{print $1}')"
    PUBLIC_URL="http://$SERVER_IP"
  else
    PUBLIC_URL="https://$SITE_ADDRESS"
  fi
fi

echo "-> Собираем и запускаем контейнеры TransPort + PostgreSQL + HTTPS..."
docker compose --env-file .env.production up -d --build

echo ""
echo "========================================================"
echo "  ГОТОВО! Ваша площадка TransPort (TP) запущена:"
echo "  Публичная ссылка: $PUBLIC_URL"
echo ""
echo "  Ваш ключ владельца (PLATFORM_ADMIN_KEY):"
grep '^PLATFORM_ADMIN_KEY=' .env.production | cut -d= -f2
echo "  (Сохраните этот ключ и файл .env.production в надёжном месте!)"
echo "========================================================"
