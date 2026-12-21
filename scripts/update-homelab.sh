#!/usr/bin/env bash
set -Eeuo pipefail

usage() { echo 'Usage: ./update-homelab.sh [-y] [vX.Y.Z]'; }
for command in docker flock; do
  command -v "$command" >/dev/null || { echo "Missing command: $command" >&2; exit 1; }
done
assume_yes=false
tag=
while [[ $# -gt 0 ]]; do
  case "$1" in
    -y|--yes) assume_yes=true ;;
    -h|--help) usage; exit 0 ;;
    *) [[ -z $tag && $1 =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || { usage >&2; exit 1; }; tag=$1 ;;
  esac
  shift
done
root=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
cd "$root"
[[ -f deploy/bot.env && -f deploy/web.env ]] || { echo 'Expected deploy/bot.env and deploy/web.env in the installation directory.' >&2; exit 1; }
mkdir -p .rato
exec 9>.rato/update.lock
flock -n 9 || { echo 'Another update is running.' >&2; exit 1; }
repo=gdsantana/RatoMusicBot
endpoint=
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  resolved=$(gh release view ${tag:+"$tag"} --repo "$repo" --json tagName,isDraft,isPrerelease --jq 'select(.isDraft == false and .isPrerelease == false) | .tagName')
else
  endpoint=latest
  [[ -z $tag ]] || endpoint="tags/$tag"
  resolved=$(curl -fsSL "https://api.github.com/repos/$repo/releases/$endpoint" | jq -er 'select(.draft == false and .prerelease == false) | .tag_name')
fi
[[ $resolved =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ && ( -z $tag || $tag == "$resolved" ) ]] || { echo 'Expected a published stable release tagged vX.Y.Z.' >&2; exit 1; }
tag=$resolved
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [[ -n ${endpoint:-} ]]; then
  curl -fsSL "https://github.com/$repo/releases/download/$tag/rato-compose.yml" -o "$work/rato-compose.yml"
else
  gh release download "$tag" --repo "$repo" --pattern rato-compose.yml --dir "$work"
fi
[[ -f $work/rato-compose.yml && ! -L $work/rato-compose.yml ]] || { echo 'Release deployment file is missing.' >&2; exit 1; }
project=${RATO_COMPOSE_PROJECT:-}
for container in rato-music-bot rato-music-web; do
  existing=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$container" 2>/dev/null || true)
  if [[ -n $existing && $existing != '<no value>' ]]; then
    [[ -z $project || $project == "$existing" ]] || { echo 'Existing containers belong to a different Compose project.' >&2; exit 1; }
    project=$existing
  fi
done
[[ -n $project ]] || { echo 'Cannot detect the existing Compose project. Set RATO_COMPOSE_PROJECT explicitly.' >&2; exit 1; }
mkdir -p ".rato/releases/$tag"
cp "$work/rato-compose.yml" ".rato/releases/$tag/compose.yml"
export RATO_VERSION=$tag
compose=(docker compose --project-name "$project" --project-directory "$root" --env-file "$root/deploy/web.env" -f "$root/.rato/releases/$tag/compose.yml")
"${compose[@]}" config --quiet
docker network inspect rato-network >/dev/null
"${compose[@]}" pull rato-music-bot rato-music-web
printf 'Release: %s\nCompose project: %s\n' "$tag" "$project"
if [[ -f .rato/deployed-version ]]; then printf 'Previous completed release: %s\n' "$(cat .rato/deployed-version)"; fi
if [[ $assume_yes != true ]]; then
  read -r -p 'Update the bot and web containers? [y/N] ' answer || exit 1
  [[ $answer == y || $answer == Y ]] || { echo 'Update cancelled.'; exit 1; }
fi
# The optional YouTube fallback must not gate Discord playback.
"${compose[@]}" up -d --no-build youtube-pot-provider
"${compose[@]}" up -d --no-build --no-deps --wait --wait-timeout 120 rato-music-bot rato-music-web
"${compose[@]}" ps
printf '%s\n' "$tag" > .rato/deployed-version
printf 'Containers updated. Verify login, Supabase and Discord playback.\n'
