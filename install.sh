#!/bin/sh
# Installs or updates Castnody. On a server that doesn't have it yet:
#
#   curl -fsSL https://raw.githubusercontent.com/lakshitha1629/Castnody/main/install.sh | sudo sh -s -- <domain> <admin-email>
#
# In a copy of the repository: ./install.sh <domain> <admin-email>, or ./install.sh local
set -eu

ARCHIVE=https://github.com/lakshitha1629/Castnody/archive/refs/heads/main.tar.gz

usage() {
  echo "Usage: install.sh <domain> <admin-email>"
  echo "       install.sh local            try it on this machine, no TLS"
}

secret() { od -An -v -tx1 -N "$1" /dev/urandom | tr -d ' \n'; }

install_docker() {
  docker compose version >/dev/null 2>&1 && return
  if [ "$(uname -s)" != Linux ]; then
    echo "Install Docker Desktop first: https://docs.docker.com/desktop/" >&2
    exit 1
  fi
  if [ "$(id -u)" != 0 ]; then
    echo "Docker with the Compose plugin is missing. Run this again with sudo to install it." >&2
    exit 1
  fi
  echo "Installing Docker"
  curl -fsSL https://get.docker.com | sh
  docker compose version >/dev/null
}

# Piped into a shell there are no files next to the script, so fetch them.
enter_folder() {
  here=$(dirname "$0")
  if [ -f "$here/install.sh" ] && [ -f "$here/compose.yml" ]; then
    cd "$here"
    return
  fi
  dir=${CASTNODY_DIR:-/opt/castnody}
  if [ -n "$(ls -A "$dir" 2>/dev/null)" ] && ! grep -qs "^name: castnody" "$dir/compose.yml"; then
    echo "$dir has other files in it. Set CASTNODY_DIR to an empty or new folder." >&2
    exit 1
  fi
  echo "Downloading Castnody to $dir"
  mkdir -p "$dir"
  cd "$dir"
  curl -fsSL "$ARCHIVE" -o castnody.tar.gz
  rm -rf server web deploy
  tar -xzf castnody.tar.gz --strip-components=1
  rm castnody.tar.gz
}

# A function, so that the shell has read the whole script before anything runs.
main() {
  domain=${1:-}
  email=${2:-admin@localhost}

  enter_folder

  if [ -f .env ]; then
    echo "Keeping the existing .env"
  else
    if [ -z "$domain" ] || { [ "$domain" != local ] && [ $# -lt 2 ]; }; then
      usage >&2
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

  install_docker
  docker compose up -d --build --wait

  echo
  echo "Castnody is running at $(sed -n 's/^PUBLIC_URL=//p' .env)"
  echo "Sign in with ADMIN_EMAIL and ADMIN_PASSWORD from $(pwd)/.env"
}

main "$@"
