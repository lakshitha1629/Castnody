#!/bin/sh
# Usage: ./install.sh <domain> <admin-email>
#        ./install.sh local            try it on this machine, no TLS
set -eu
cd "$(dirname "$0")"

domain=${1:-}
email=${2:-admin@localhost}
secret() { openssl rand -hex "$1"; }

docker compose version >/dev/null 2>&1 || { echo "Docker with the Compose plugin is required." >&2; exit 1; }

if [ -f .env ]; then
  echo "Keeping the existing .env"
else
  if [ -z "$domain" ] || { [ "$domain" != local ] && [ $# -lt 2 ]; }; then
    sed -n '2,3s/^# //p' "$0" >&2
    exit 1
  fi
  if [ "$domain" = local ]; then
    site=:80 url=http://localhost:8080 rtmp=rtmp://localhost/live http=8080 https=8443
  else
    site=$domain url=https://$domain rtmp=rtmp://$domain/live http=80 https=443
  fi
  umask 077
  sed -e "s|^SITE_ADDRESS=.*|SITE_ADDRESS=$site|" \
      -e "s|^PUBLIC_URL=.*|PUBLIC_URL=$url|" \
      -e "s|^RTMP_URL=.*|RTMP_URL=$rtmp|" \
      -e "s|^HTTP_PORT=.*|HTTP_PORT=$http|" \
      -e "s|^HTTPS_PORT=.*|HTTPS_PORT=$https|" \
      -e "s|^ADMIN_EMAIL=.*|ADMIN_EMAIL=$email|" \
      -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$(secret 10)|" \
      -e "s|^DB_PASSWORD=.*|DB_PASSWORD=$(secret 24)|" \
      -e "s|^APP_SECRET=.*|APP_SECRET=$(secret 32)|" \
      -e "s|^ENGINE_SECRET=.*|ENGINE_SECRET=$(secret 24)|" \
      .env.example > .env
fi

docker compose up -d --build --wait

echo
echo "Castnody is running at $(sed -n 's/^PUBLIC_URL=//p' .env)"
echo "Sign in with ADMIN_EMAIL and ADMIN_PASSWORD from .env"
