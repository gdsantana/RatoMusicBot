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
if [[ $1 == release && $2 == view ]]; then
  echo v2.2.0
elif [[ $1 == release && $2 == download ]]; then
  [[ ${MOCK_MISSING:-} != 1 ]] || exit 1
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
if [[ $1 == inspect ]]; then
  if [[ ${MOCK_CONFLICT:-} == 1 && ${*: -1} == rato-music-web ]]; then echo other; else echo existing-project; fi
fi
MOCK
chmod +x "$tmp/bin/gh" "$tmp/bin/docker"
export PATH="$tmp/bin:$PATH"
(cd "$tmp/install" && ./update-homelab.sh -y >/dev/null)
[[ $(cat "$tmp/install/.rato/deployed-version") == v2.2.0 ]]
grep -q -- '--project-name existing-project' "$MOCK_LOG"
grep -q -- 'pull rato-music-bot rato-music-web' "$MOCK_LOG"
grep -q -- 'up -d --no-build' "$MOCK_LOG"
[[ $(cat "$tmp/install/deploy/bot.env") == 'BOT_API_TOKEN=unchanged' ]]
: > "$MOCK_LOG"
if (cd "$tmp/install" && MOCK_CONFLICT=1 ./update-homelab.sh -y >/dev/null 2>&1); then exit 1; fi
! grep -q ' up -d ' "$MOCK_LOG"
: > "$MOCK_LOG"
if (cd "$tmp/install" && MOCK_MISSING=1 ./update-homelab.sh -y >/dev/null 2>&1); then exit 1; fi
! grep -q ' up -d ' "$MOCK_LOG"
echo 'update-homelab checks passed'
