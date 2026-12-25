// Starts a checkout for measurement: simulated Supabase, the real bot API and the production web server.
import { fork, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminKey, guildId, jwtSecret, startFakeSupabase } from './fake-supabase.mjs';

const ports = { supabase: 54399, bot: 5099, web: 3099 };
export const botToken = 'bench-token';
export const botUrl = `http://127.0.0.1:${ports.bot}`;
// The system clock may be adjusted between the start of two processes. This one is the same in all of them.
export const now = () => Number(process.hrtime.bigint()) / 1e6;
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export async function startStack({ root, latencyMs, discordRestMs, youtubeMetadataMs, build, jwt }) {
  const base = `http://127.0.0.1:${ports.web}`;
  const supabaseUrl = `http://127.0.0.1:${ports.supabase}`;
  const env = {
    ...process.env,
    NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', HOSTNAME: '127.0.0.1', PORT: String(ports.web), NO_PROXY: '127.0.0.1,localhost',
    API_PORT: String(ports.bot), BOT_API_TOKEN: botToken, BOT_INTERNAL_API_URL: botUrl,
    NEXT_PUBLIC_SITE_URL: base, RATO_SITE_URL: base,
    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl, RATO_SUPABASE_URL: supabaseUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'bench-key', RATO_SUPABASE_PUBLISHABLE_KEY: 'bench-key', SUPABASE_SECRET_KEY: adminKey, SUPABASE_JWT_SECRET: jwt === 'hs256-secret' ? jwtSecret : '',
    DISCORD_REST_MS: String(discordRestMs), YOUTUBE_METADATA_MS: String(youtubeMetadataMs), BENCH_GUILD_ID: guildId,
    OPERATIONAL_LOG_DIR: join(root, '.operational-logs')
  };

  if (build) {
    const result = spawnSync('pnpm', ['--filter', '@rato-music/web', 'build'], { cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'] });
    if (result.status !== 0) throw new Error('Web build failed');
  }
  // Same layout as apps/web/Dockerfile.
  const web = join(root, 'apps/web');
  const standalone = join(web, '.next/standalone/apps/web');
  cpSync(join(web, '.next/static'), join(standalone, '.next/static'), { recursive: true });
  cpSync(join(web, 'messages'), join(standalone, 'messages'), { recursive: true });
  if (existsSync(join(web, 'assets'))) cpSync(join(web, 'assets'), join(standalone, 'assets'), { recursive: true });

  const supabase = await startFakeSupabase({ port: ports.supabase, latencyMs, jwt });
  const bot = fork(join(dirname(fileURLToPath(import.meta.url)), 'bot-host.cjs'), { cwd: join(root, 'apps/bot'), env, execArgv: ['--import', 'tsx'] });
  const server = spawn(process.execPath, ['server.js'], { cwd: standalone, env, stdio: ['ignore', 'ignore', 'inherit'] });
  const stop = () => { bot.kill('SIGKILL'); server.kill('SIGKILL'); supabase.close(); };
  process.once('exit', stop);

  /** Called with every playback snapshot the bot publishes. */
  const listeners = new Set();
  const { mixerId, trackId } = await new Promise((done, fail) => {
    bot.on('message', (message) => message.type === 'ready' ? done(message) : listeners.forEach((listener) => listener(message)));
    bot.on('exit', (code) => fail(new Error(`Bot exited: ${code}`)));
  });
  for (let attempt = 0; !(await fetch(`${base}/api/bot/health`).then((response) => response.ok, () => false)); attempt++) {
    if (attempt > 100) throw new Error('Web server did not start');
    await wait(100);
  }
  return { base, listeners, mixerId, stop, supabase, trackId };
}
