#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

install_rato() {
  local dir=${1:-"$HOME/rato-music"} repo=gdsantana/RatoMusicBot
  local id token site url public secret internal answer
  for cmd in docker flock openssl; do
    command -v "$cmd" >/dev/null || { echo "Missing: $cmd" >&2; exit 1; }
  done
  docker compose up --help | grep -- '--wait-timeout' >/dev/null || { echo 'Update Docker Compose v2.' >&2; exit 1; }
  docker info >/dev/null
  if [[ -e $dir || -L $dir ]]; then
    echo "Choose a new directory. Existing path preserved: $dir" >&2
    exit 1
  fi
  for container in rato-music-bot rato-music-web youtube-pot-provider; do
    if docker container inspect "$container" >/dev/null 2>&1; then
      echo "$container already exists. Use update-homelab.sh instead." >&2
      exit 1
    fi
  done
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
    gh release download --repo "$repo" --pattern update-homelab.sh --dir "$work"
  else
    command -v jq >/dev/null || { echo 'Install jq for public releases.' >&2; exit 1; }
    curl -fsSL "https://github.com/$repo/releases/latest/download/update-homelab.sh" -o "$work/update-homelab.sh"
  fi
  [[ -s $work/update-homelab.sh ]] || { echo "Missing release updater." >&2; exit 1; }
  bash -n "$work/update-homelab.sh"
  echo "Install in $dir. Use a dedicated Discord application and a configured Supabase project."
  read -rp 'Discord Application ID: ' id
  read -rsp 'Discord bot token: ' token; echo
  read -rp 'Dashboard URL (https://music.example.com or http://localhost:3000): ' site
  read -rp 'Supabase project URL: ' url
  read -rp 'Supabase publishable key: ' public
  read -rsp 'Supabase secret key: ' secret; echo
  if [[ ! $id =~ ^[0-9]{17,20}$ || ! $token =~ ^[A-Za-z0-9._-]+$ ||
        ! $site =~ ^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?/?$ ||
        ! $url =~ ^https://[A-Za-z0-9.-]+/?$ ||
        ! $public =~ ^sb_publishable_[A-Za-z0-9_-]+$ || ! $secret =~ ^sb_secret_[A-Za-z0-9_-]+$ ]]; then
    echo 'Invalid ID, token, URL or key. Check the Supabase key types.' >&2
    exit 1
  fi
  read -rp 'Start services and replace global slash commands for this Discord app? [y/N] ' answer
  [[ $answer == [yY] ]] || exit 1
  internal=$(openssl rand -hex 32)
  mkdir -m 700 -- "$dir"
  cd -- "$dir"
  mkdir deploy
  install -m 700 "$work/update-homelab.sh" .
  printf 'NODE_ENV=production\nCLIENT_ID=%s\nDISCORD_TOKEN=%s\nBOT_API_TOKEN=%s\n' "$id" "$token" "$internal" > deploy/bot.env
  printf 'NODE_ENV=production\nAPI_BIND_ADDRESS=127.0.0.1\nNEXT_PUBLIC_SITE_URL=%s\nNEXT_PUBLIC_SUPABASE_URL=%s\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\nSUPABASE_SECRET_KEY=%s\nBOT_API_TOKEN=%s\n' \
    "${site%/}" "${url%/}" "$public" "$secret" "$internal" > deploy/web.env
  echo "To retry from $dir: RATO_COMPOSE_PROJECT=rato-music ./update-homelab.sh"
  docker network inspect rato-network >/dev/null 2>&1 || docker network create rato-network
  RATO_COMPOSE_PROJECT=rato-music ./update-homelab.sh -y
  docker exec rato-music-bot node apps/bot/dist/discord/deploy-commands.js
  echo "Open ${site%/}/login to sign in."
}

# Read prompts from the terminal even when Bash is consuming a pipe.
if [[ -t 0 ]]; then
  install_rato "$@"
else
  install_rato "$@" </dev/tty
fi
