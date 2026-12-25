// Usage: node scripts/latency-benchmark/run.mjs [--root <checkout>] [--rtt 40] [--samples 20] [--idle] [--jwt hs256|hs256-secret] [--login] [--no-build] [--json out.json]
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSessionCookie, getFirstPlaylistId, guildId, soundIds } from './fake-supabase.mjs';
import { now, startStack, wait } from './stack.mjs';

const option = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
};
const root = resolve(option('root', join(dirname(fileURLToPath(import.meta.url)), '../..')));
const latencyMs = Number(option('rtt', 40));
const discordRestMs = Number(option('discord', 120));
const youtubeMetadataMs = Number(option('youtube', 900));
const samples = Number(option('samples', 20));
const { base, listeners, mixerId, stop, supabase, trackId } = await startStack({
  root, latencyMs, discordRestMs, youtubeMetadataMs, jwt: option('jwt'), build: !process.argv.includes('--no-build')
});

let sessionNumber = 0;
const playlistOf = new Map();
const newCookie = async () => {
  const id = `${process.pid}-${++sessionNumber}`;
  if (process.argv.includes('--login')) return logIn(id);
  const { name, playlistId, value } = createSessionCookie(id);
  playlistOf.set(`${name}=${value}`, playlistId);
  return `${name}=${value}`;
};
/** Without --login, the server receives a session it has never seen, as after a restart. */
async function logIn(id) {
  const verifier = Buffer.from('"verifier"').toString('base64url');
  const response = await fetch(`${base}/auth/callback?code=${id}`, { redirect: 'manual', headers: { cookie: `sb-127-auth-token-code-verifier=base64-${verifier}` } });
  const cookie = response.headers.getSetCookie().map((value) => value.split(';')[0]).filter((value) => /^sb-127-auth-token(\.\d+)?=./.test(value)).join('; ');
  const session = JSON.parse(Buffer.from(cookie.replaceAll(/(?:^|; )[^=]+=/g, '').replace('base64-', ''), 'base64url'));
  playlistOf.set(cookie, getFirstPlaylistId(session.user.id));
  return cookie;
}
const request = async (cookie, path, body) => {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET', redirect: 'manual',
    headers: { cookie, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body)
  });
  const text = await response.text();
  if (response.status !== 200) throw new Error(`${path}: HTTP ${response.status} ${text.slice(0, 200)}`);
  return text;
};
const command = (cookie, name, body, matches) => measure(cookie, `/api/bot/commands/${name}`, { guildId, ...body }, matches);
async function measure(cookie, path, body, matches = () => true) {
  const started = now();
  let applied;
  const reflected = new Promise((done, fail) => {
    const timer = setTimeout(() => { listeners.delete(listener); fail(new Error(`${path} was not reflected`)); }, 10_000);
    const listener = (message) => {
      if (message.at < started || !matches(message.snapshot)) return;
      clearTimeout(timer); listeners.delete(listener); applied = message.at - started; done();
    };
    listeners.add(listener);
  });
  const responded = request(cookie, path, body).then(() => now() - started);
  const [response] = await Promise.all([responded, reflected]);
  return { applied, response };
}
let loopMode = 'off';
// Repeating the current mode publishes nothing, so every call must change it.
const nextLoop = () => ({ mode: (loopMode = loopMode === 'off' ? 'queue' : 'off') });
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const p95 = (values) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * 0.95))];
const results = {};
const record = (name, values, supabaseRequests) => {
  results[name] = { median: +median(values).toFixed(1), p95: +p95(values).toFixed(1), supabaseRequests };
};

try {
  // Gives the web server time to finish what it loads at startup.
  await wait(500);
  // JIT and connection warm-up with sessions that are not measured, except for the first page.
  for (let index = 0; index < 30; index++) {
    const cookie = await newCookie();
    const started = now();
    await request(cookie, '/pt/dashboard');
    if (index === 0) record('load: first dashboard HTML after server start', [now() - started]);
    await request(cookie, `/api/playlists/${playlistOf.get(cookie)}/items?limit=25&offset=0`);
    await command(cookie, 'loop', nextLoop());
  }

  const cookie = await newCookie();
  const sse = new AbortController();
  const events = await fetch(`${base}/api/bot/guilds/${guildId}/playback/events`, { headers: { cookie }, signal: sse.signal });
  events.body.pipeTo(new WritableStream()).catch(() => {});

  const controls = [
    ['pause', () => ({}), (snapshot) => snapshot.status === 'paused'],
    ['resume', () => ({}), (snapshot) => snapshot.status === 'playing'],
    ['loop', () => nextLoop()],
    ['mixer-volume', (index) => ({ sessionId: mixerId, trackId, volume: index % 100 })],
    ['queue-move', () => ({ fromIndex: 0, toIndex: 1 })]
  ];
  const applied = [];
  const responses = [];
  const before = supabase.state.requests.length;
  for (let index = 1; index <= samples; index++) {
    for (const [name, body, matches] of controls) {
      const result = await command(cookie, name, body(index), matches);
      applied.push(result.applied); responses.push(result.response);
    }
  }
  const perCommand = (supabase.state.requests.length - before) / applied.length;
  record('command: click -> applied by bot', applied, perCommand);
  record('command: click -> HTTP response', responses, perCommand);

  const cold = [];
  for (let index = 0; index < samples; index++) cold.push((await command(await newCookie(), 'loop', nextLoop())).applied);
  record('command: first one of a session', cold);

  if (process.argv.includes('--idle')) {
    await wait(75_000);
    record('command: after 75 s idle, dashboard open', [(await command(cookie, 'loop', { mode: 'song' })).applied]);
  }

  const plays = [];
  const playlistPlays = [];
  const prefetchedPlays = [];
  for (let index = 0; index < 5; index++) {
    const play = (id, extra) => command(cookie, 'play', { link: `https://www.youtube.com/watch?v=${id}`, voiceChannelId: '200000000000000001', ...extra },
      (snapshot) => snapshot.songs.some((title) => title.includes(id)));
    plays.push((await play(`direct${String(index).padStart(5, '0')}`)).applied);
    const listed = `listed${String(index).padStart(5, '0')}`;
    playlistPlays.push((await play(listed, { metadata: { title: `Track ${listed}`, duration: '3:00' } })).applied);
    const pasted = `pasted${String(index).padStart(5, '0')}`;
    await request(cookie, '/api/bot/commands/prefetch', { guildId, link: `https://www.youtube.com/watch?v=${pasted}` }).catch(() => {});
    await wait(1200);
    prefetchedPlays.push((await play(pasted)).applied);
  }
  record('play: link never seen before', plays);
  record('play: playlist item', playlistPlays);
  record('play: pasted link, 1.2 s before click', prefetchedPlays);

  // Checkouts older than the soundpad do not have it.
  if (existsSync(join(root, 'apps/web/src/lib/soundpad'))) {
    const soundpad = `/api/bot/guilds/${guildId}/soundpad`;
    const seen = new Set();
    const playSound = async (soundId) => {
      // Longer than the cooldown between sounds and than the sound itself.
      await wait(700);
      const { applied } = await measure(cookie, `${soundpad}/play`, { soundId }, ({ soundpad: { activeEffects } }) => {
        const started = activeEffects.some((effect) => effect.soundId === soundId && !seen.has(effect.id));
        activeEffects.forEach((effect) => seen.add(effect.id));
        return started;
      });
      return applied;
    };
    const catalogs = [];
    for (let index = 0; index < samples; index++) {
      const started = now();
      if (!(await request(cookie, soundpad)).includes('Sound 39')) throw new Error('Incomplete soundpad catalog');
      catalogs.push(now() - started);
    }
    record('soundpad: first catalog after server start', catalogs.slice(0, 1));
    record('soundpad: catalog', catalogs.slice(1));

    await wait(1200);
    const first = [];
    const again = [];
    for (let index = 0; index < samples; index++) first.push(await playSound(soundIds[index % soundIds.length]));
    const count = supabase.state.requests.length;
    for (let index = 0; index < samples; index++) again.push(await playSound(soundIds[0]));
    record('soundpad: sound never played, catalog open for 1.2 s', first);
    record('soundpad: sound played before', again, (supabase.state.requests.length - count) / samples);

    const volumes = [];
    for (let index = 0; index < samples; index++) volumes.push((await measure(cookie, `${soundpad}/volume`, { volume: index % 50 }, (snapshot) => snapshot.soundpad.volume === index % 50)).applied);
    record('soundpad: volume request -> applied by bot', volumes);
  }

  const loads = {
    'load: dashboard HTML': '/pt/dashboard', 'load: guilds': '/api/bot/guilds', 'load: voice channels': `/api/bot/guilds/${guildId}/channels`,
    'load: playlists': '/api/playlists?limit=12&offset=0', 'load: playlist items': '/api/playlists/:id/items?limit=25&offset=0'
  };
  const load = async (session, path) => {
    const started = now();
    const text = await request(session, path.replace(':id', playlistOf.get(session)));
    const duration = now() - started;
    // An empty answer would look fast.
    const expected = path.includes('/items') ? 'Track' : path.includes('playlists') ? 'Playlist 1' : path.includes('dashboard') ? '<main' : '"id"';
    if (!text.includes(expected)) throw new Error(`${path}: incomplete response ${text.slice(0, 200)}`);
    return duration;
  };
  for (const [name, path] of Object.entries(loads)) {
    for (const mode of ['cold', 'warm']) {
      const values = [];
      const session = await newCookie();
      if (mode === 'warm') await load(session, path);
      const count = supabase.state.requests.length;
      for (let index = 0; index < samples; index++) values.push(await load(mode === 'cold' ? await newCookie() : session, path));
      record(`${name} (${mode} session)`, values, (supabase.state.requests.length - count) / samples);
    }
  }
  // The browser requests in parallel what the page does not bring.
  for (const mode of ['cold', 'warm']) {
    const values = [];
    const session = await newCookie();
    if (mode === 'warm') await request(session, '/pt/dashboard');
    for (let index = 0; index < samples; index++) {
      const target = mode === 'cold' ? await newCookie() : session;
      const started = now();
      const html = await request(target, '/pt/dashboard');
      await Promise.all([
        html.includes('Bench guild') || request(target, '/api/bot/guilds'),
        html.includes('Playlist 12') || request(target, '/api/playlists?limit=12&offset=0')
      ]);
      values.push(now() - started);
    }
    record(`load: dashboard with guilds and playlists (${mode} session)`, values);
  }

  // Each request is different, so no earlier read can have stored its response.
  const pages = [];
  const searches = [];
  for (let index = 0; index < samples; index++) {
    pages.push(await load(await newCookie(), `/api/playlists/:id/items?limit=${26 + index}&offset=25`));
    searches.push(await load(await newCookie(), `/api/playlists/:id/items?limit=25&offset=0&search=track%20${index + 1}`));
  }
  record('load: playlist items, page never read before', pages);
  record('load: playlist items, search never done before', searches);
  sse.abort();
  await wait(latencyMs * 2 + 1500);
  results.auditRows = supabase.state.audits.length;
  console.log(`root=${root} supabaseRtt=${latencyMs}ms discordRest=${discordRestMs}ms youtubeMetadata=${youtubeMetadataMs}ms`);
  console.table(results);
  if (option('json')) writeFileSync(option('json'), JSON.stringify(results, null, 2));
} finally {
  stop();
}
process.exit(0);
