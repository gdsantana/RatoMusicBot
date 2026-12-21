#!/usr/bin/env bash
set -Eeuo pipefail
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/install/deploy"
cp "$root/scripts/update-homelab.sh" "$tmp/install/update-homelab.sh"
printf 'BOT_API_TOKEN=unchanged\n' > "$tmp/install/deploy/bot.env"
printf 'BOT_API_TOKEN=unchanged\n' > "$tmp/install/deploy/web.env"
export MOCK_LOG="$tmp/calls" MOCK_COMPOSE="$root/deploy/compose.release.yml"
cat > "$tmp/bin/gh" <<'MOCK'
#!/usr/bin/env bash
set -eu
if [[ $1 == auth ]]; then
  exit "${MOCK_PUBLIC:-0}"
elif [[ $1 == release && $2 == view ]]; then
  echo "${MOCK_TAG:-v2.2.0}"
elif [[ $1 == release && $2 == download ]]; then
  [[ ${MOCK_MISSING:-} != 1 ]] || exit 1
  if [[ "$*" == *update-homelab.sh* ]]; then
    cp "$MOCK_UPDATER" "${@: -1}/update-homelab.sh"
    exit
  fi
  while [[ $1 != --dir ]]; do shift; done
  cp "$MOCK_COMPOSE" "$2/rato-compose.yml"
else
  exit 1
fi
MOCK
cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
set -eu
printf '%s\n' "$*" >> "$MOCK_LOG"
if [[ ${MOCK_UNHEALTHY:-} == 1 && " $* " == *" --wait "* ]]; then exit 1; fi
if [[ $1 == container ]]; then exit 1; fi
if [[ "$*" == 'compose up --help' ]]; then echo --wait-timeout; fi
if [[ $1 == inspect && ${MOCK_NEW:-} != 1 ]]; then
  if [[ ${MOCK_CONFLICT:-} == 1 && ${*: -1} == rato-music-web ]]; then echo other; else echo existing-project; fi
fi
MOCK
cat > "$tmp/bin/curl" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$2" in
  */update-homelab.sh) cp "$MOCK_UPDATER" "$4" ;;
  */releases/latest) echo '{"draft":false,"prerelease":false,"tag_name":"v2.2.0"}' ;;
  */download/v2.2.0/rato-compose.yml) cp "$MOCK_COMPOSE" "$4" ;;
  *) exit 1 ;;
esac
MOCK
chmod +x "$tmp/bin/gh" "$tmp/bin/docker" "$tmp/bin/curl"
export PATH="$tmp/bin:$PATH"
(cd "$tmp/install" && ./update-homelab.sh -y >/dev/null)
[[ $(cat "$tmp/install/.rato/deployed-version") == v2.2.0 ]]
grep -q -- '--project-name existing-project' "$MOCK_LOG"
grep -q -- 'pull rato-music-bot rato-music-web' "$MOCK_LOG"
grep -q -- 'up -d --no-build youtube-pot-provider' "$MOCK_LOG"
grep -q -- 'up -d --no-build --no-deps --wait --wait-timeout 120 rato-music-bot rato-music-web' "$MOCK_LOG"
if (cd "$tmp/install" && MOCK_TAG=v2.3.0 MOCK_UNHEALTHY=1 ./update-homelab.sh -y >/dev/null); then exit 1; fi
[[ $(cat "$tmp/install/.rato/deployed-version") == v2.2.0 ]]
[[ $(cat "$tmp/install/deploy/bot.env") == 'BOT_API_TOKEN=unchanged' ]]
: > "$MOCK_LOG"
if (cd "$tmp/install" && MOCK_CONFLICT=1 ./update-homelab.sh -y >/dev/null 2>&1); then exit 1; fi
! grep -q ' up -d ' "$MOCK_LOG"
: > "$MOCK_LOG"
if (cd "$tmp/install" && MOCK_MISSING=1 ./update-homelab.sh -y >/dev/null 2>&1); then exit 1; fi
! grep -q ' up -d ' "$MOCK_LOG"
export MOCK_NEW=1 MOCK_UPDATER="$root/scripts/update-homelab.sh" INSTALLER="$root/scripts/install.sh"
for MOCK_PUBLIC in 0 1; do
  export MOCK_PUBLIC HOME="$tmp/home-$MOCK_PUBLIC"
  mkdir "$HOME"
  if printf '%s\n' 123456789012345678 test.token http://localhost:3000 https://example.supabase.co sb_secret_wrong sb_secret_test y |
    script -qec 'cat "$INSTALLER" | bash' /dev/null >/dev/null; then exit 1; fi
  [[ ! -e $HOME/rato-music ]]
  printf '%s\n' 123456789012345678 test.token http://localhost:3000 https://example.supabase.co sb_publishable_test sb_secret_test y |
    script -qec 'cat "$INSTALLER" | bash' /dev/null >/dev/null
  dir="$HOME/rato-music"
  [[ $(cat "$dir/.rato/deployed-version") == v2.2.0 ]]
  [[ $(stat -c %a "$dir/deploy/web.env") == 600 && $(stat -c %a "$dir/deploy/bot.env") == 600 ]]
  grep -q '^API_BIND_ADDRESS=127.0.0.1$' "$dir/deploy/web.env"
  if grep -q 'SUPABASE_SECRET_KEY' "$dir/deploy/bot.env"; then exit 1; fi
  if grep -q 'DISCORD_TOKEN' "$dir/deploy/web.env"; then exit 1; fi
  grep -Eq '^BOT_API_TOKEN=[a-f0-9]{64}$' "$dir/deploy/bot.env"
  cmp <(grep ^BOT_API_TOKEN "$dir/deploy/bot.env") <(grep ^BOT_API_TOKEN "$dir/deploy/web.env")
  grep -q 'exec rato-music-bot node apps/bot/dist/discord/deploy-commands.js' "$MOCK_LOG"
  if script -qec 'bash "$INSTALLER"' /dev/null </dev/null >/dev/null; then exit 1; fi
done
echo 'install and update checks passed'
