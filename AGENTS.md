# AGENTS.md

## Repo Shape
- This is a pnpm workspace pinned to `pnpm@11.2.2`; the implemented packages are `apps/bot` (`@rato-music/bot`), `apps/web` (`@rato-music/web`, the Next.js dashboard) and `packages/shared` (`@rato-music/log-files`).
- `packages/{database,config}` are placeholders with `.gitkeep`; the Supabase schema lives in `supabase/migrations`.
- The bot entrypoint is `apps/bot/src/index.ts`; Discord client/event wiring lives under `apps/bot/src/discord`, and slash command registration is `apps/bot/src/discord/deploy-commands.ts`.

## Commands
- Install with `pnpm install` from the repo root.
- Type-check with `pnpm check` or `pnpm --filter @rato-music/bot check`.
- Build with `pnpm build` or `pnpm --filter @rato-music/bot build`; output goes to `apps/bot/dist`.
- Run in development with `pnpm dev`; run built code with `pnpm start` after `pnpm build`.
- Type-check the dashboard with `pnpm check:web`.
- There are no repo lint, formatter, or test scripts configured; do not invent `pnpm test`/`pnpm lint` as verification. CI runs the bot tests with `node --import tsx --test test/*.test.cjs` from `apps/bot`.
- Measure dashboard-to-bot latency with `node scripts/latency-benchmark/run.mjs`; read `docs/PERFORMANCE.md` before changing the caches or the command path.

## Runtime And Env
- Node.js 22.12+ is required; Docker uses `node:22-bookworm-slim` and activates `pnpm@11.2.2` via Corepack.
- Environment is loaded from the repo-root `.env` by `apps/bot/src/config/load-env.ts`; required keys are `DISCORD_TOKEN` and `CLIENT_ID`, with optional `API_HOST`/`API_PORT`.
- Local API defaults to `http://localhost:5000`; Docker Compose overrides `API_HOST=0.0.0.0` and maps `${API_PORT:-5000}`.
- `pnpm deploy` runs built JS (`dist/discord/deploy-commands.js`), so run `pnpm build` first and ensure `.env` has Discord credentials.
- Slash commands are registered globally and can take a few minutes to appear in Discord.

## Architecture Notes
- `apps/bot/src/index.ts` loads env, creates the Discord client, registers Discord events, starts the HTTP API, and logs into Discord.
- Slash command handlers live in `apps/bot/src/discord/commands`; `/play` delegates to `apps/bot/src/music/play-service.ts` and `youtube-resolver.ts` before queue playback.
- The only implemented HTTP route is `GET /health`; `docs/API_COMMUNICATION.md` contains proposed future endpoints, not current behavior.
- Music queues are in-memory per Discord guild in `apps/bot/src/music/queue-manager.ts`; queues are lost on process restart and there is no persistence layer yet.
- `play-dl` is used for YouTube validation/search/metadata. Streaming uses `yt-dlp` with `visionos` and `mweb` + bgutil PO Token fallback; Discord consumes yt-dlp stdout, while browser playback uses ranged `fetch` responses. See `docs/DEBUG_PLAY_STREAM.md`.
- YouTube `HTTP 403` stream failures may be caused by video/IP/client blocking rather than local code; see `docs/DEBUG_PLAY_STREAM.md` before changing the stream fallback logic.
