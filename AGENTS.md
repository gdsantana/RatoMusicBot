# AGENTS.md

## Repo Shape
- This is a pnpm workspace pinned to `pnpm@11.2.2`; it has two apps: `apps/bot` (`@rato-music/bot`, Discord bot plus internal Fastify API) and `apps/web` (`@rato-music/web`, Next.js dashboard and authenticated proxy to the bot API).
- `packages/shared` is `@rato-music/log-files`. `packages/database` and `packages/config` are empty placeholders; the database schema lives in `supabase/migrations`.
- The bot entrypoint is `apps/bot/src/index.ts`; Discord client/event wiring lives under `apps/bot/src/discord`, and slash command registration is `apps/bot/src/discord/deploy-commands.ts`.

## Commands
- Install with `pnpm install` from the repo root.
- `pnpm check`, `pnpm build` and `pnpm start` cover only the bot. The web equivalents are `pnpm check:web`, `pnpm build:web` and `pnpm start:web`.
- `pnpm dev` runs both apps; `pnpm dev:bot` and `pnpm dev:web` run one.
- `pnpm test` runs the bot, web and `packages/shared` tests. There is no `pnpm lint`.
- `.github/workflows/pull-request.yml` runs the type checks, tests and both builds on every pull request to `main`.
- Changes to sessions, permissions or playlist access need a case in `apps/web/test/access.test.cjs` or `apps/web/test/playlist-access.test.cjs`.
- Tests call the real API, routes and commands. `apps/bot/test/support.cjs` replaces only Discord voice, `play-dl` and `yt-dlp`; `apps/web/test/support.cjs` replaces only the network and what Next.js provides to a request. Require it before anything from `src`, and assert what the user hears, sees or is refused instead of stubbing our own modules.
- A `todo` test records a known bug: it fails without failing the suite. Remove the mark when the bug is fixed.
- Measure dashboard-to-bot latency with `node scripts/latency-benchmark/run.mjs`; read `docs/PERFORMANCE.md` before changing the caches or the command path.

## Runtime And Env
- Node.js 22.12+ is required; Docker uses `node:22-bookworm-slim` and activates `pnpm@11.2.2` via Corepack.
- Environment is loaded from the repo-root `.env` by `apps/bot/src/config/load-env.ts`; the bot needs `DISCORD_TOKEN`, `CLIENT_ID` and `BOT_API_TOKEN`. See `.env.example` for the optional and web (Supabase) keys.
- Local API defaults to `http://localhost:5000`; Docker Compose overrides `API_HOST=0.0.0.0` and maps `${API_PORT:-5000}`.
- `pnpm deploy` runs built JS (`dist/discord/deploy-commands.js`), so run `pnpm build` first and ensure `.env` has Discord credentials.
- Slash commands are registered globally and can take a few minutes to appear in Discord.

## Architecture Notes
- `apps/bot/src/index.ts` loads env, creates the Discord client, registers Discord events, starts the HTTP API, and logs into Discord.
- Slash command handlers live in `apps/bot/src/discord/commands`; `/play` delegates to `apps/bot/src/music/play-service.ts` and `youtube-resolver.ts` before queue playback.
- The browser never calls the bot directly: it goes through the Next.js routes in `apps/web/src/app/api/bot`. Every bot route except `GET /health` requires `BOT_API_TOKEN` as a bearer token. `docs/API_COMMUNICATION.md` describes the current API; update it when routes change.
- Music queues are in-memory per Discord guild in `apps/bot/src/music/queue-manager.ts`; queues are lost on process restart. Playlists, permissions and operational logs persist in Supabase.
- `play-dl` is used for YouTube validation/search/metadata. Streaming uses `yt-dlp` with `visionos` and `mweb` + bgutil PO Token fallback; Discord consumes yt-dlp stdout, while browser playback uses ranged `fetch` responses. See `docs/DEBUG_PLAY_STREAM.md`.
- YouTube `HTTP 403` stream failures may be caused by video/IP/client blocking rather than local code; see `docs/DEBUG_PLAY_STREAM.md` before changing the stream fallback logic.
