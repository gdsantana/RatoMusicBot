// Runs the real API, commands, queue and mixer. Only Discord, YouTube and yt-dlp are replaced.
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { ChannelType, Collection } = require('discord.js');
const OpusScript = require('opusscript');

const directory = mkdtempSync(join(tmpdir(), 'rato-bot-test-'));
process.on('exit', () => rmSync(directory, { force: true, recursive: true }));
const TOKEN = 'test-token';
// Without this, tests write to the log folder of the developer.
Object.assign(process.env, { BOT_API_TOKEN: TOKEN, OPERATIONAL_LOG_DIR: join(directory, 'logs'), YTDLP_PATH: join(__dirname, 'fake-yt-dlp.cjs') });
delete process.env.YOUTUBE_POT_PROVIDER_URL;

const voice = require('@discordjs/voice');
/** Every connection that the bot opened. New ones start with `joins.status`. */
const joins = Object.assign([], { status: 'ready' });
require.cache[require.resolve('@discordjs/voice')].exports = { ...voice, joinVoiceChannel: ({ channelId, guildId }) => {
  const connection = makeConnection(joins.status);
  joins.push({ channelId, connection, guildId });
  return connection;
} };

const FRAME_BYTES = 3840;
const SAMPLE_RATE = 48000;

/** Behaves like a real voice connection: one player at a time, and packets only flow while it is ready. */
function makeConnection(status = 'ready') {
  return Object.assign(new EventEmitter(), {
    state: { status },
    packets: [],
    subscription: null,
    subscribe(player) {
      const subscription = player.subscribe(this);
      if (this.subscription && this.subscription !== subscription) this.subscription.unsubscribe();
      return this.subscription = subscription;
    },
    onSubscriptionRemoved(subscription) { if (this.subscription === subscription) this.subscription = null; },
    prepareAudioPacket(packet) { this.packets.push(packet); },
    dispatchAudio() {},
    setSpeaking() {},
    become(next) { this.state = { status: next }; this.emit(next); },
    destroy() { this.state = { status: 'destroyed' }; this.subscription?.unsubscribe(); },
  });
}

const until = async (check, message = 'Timed out') => {
  for (let i = 0; i < 500; i++) {
    const value = await check();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail(message);
};

/** A minimal Ogg file with Opus audio, like the ones yt-dlp delivers. */
function encodeOgg(packets) {
  const page = packet => {
    const segments = Buffer.alloc(Math.floor(packet.length / 255) + 1, 255);
    segments[segments.length - 1] = packet.length % 255;
    const header = Buffer.alloc(27);
    header.write('OggS');
    header.writeUInt8(segments.length, 26);
    return Buffer.concat([header, segments, packet]);
  };
  const head = Buffer.from([...Buffer.from('OpusHead'), 1, 2, 0, 0, 0x80, 0xbb, 0, 0, 0, 0, 0]);
  return Buffer.concat([page(head), page(Buffer.from('OpusTags\0\0\0\0\0\0\0\0')), ...packets.map(page)]);
}

// Each song is a different tone, so a test can tell which ones the voice channel is hearing.
const songs = {};
const videos = {};
function addSong(name, { frequency, seconds = 60, ...video }) {
  const encoder = new OpusScript(SAMPLE_RATE, 2, OpusScript.Application.AUDIO);
  const second = Array.from({ length: 50 }, (_, frame) => {
    const pcm = Buffer.alloc(FRAME_BYTES);
    for (let i = 0; i < 960; i++) {
      const sample = Math.round(6000 * Math.sin((2 * Math.PI * frequency * (frame * 960 + i)) / SAMPLE_RATE));
      pcm.writeInt16LE(sample, i * 4);
      pcm.writeInt16LE(sample, i * 4 + 2);
    }
    return encoder.encode(pcm, 960);
  });
  encoder.delete();
  const id = `song-${name}`.padEnd(11, '_').slice(0, 11);
  const audio = join(directory, `${id}.ogg`);
  writeFileSync(audio, encodeOgg(Array.from({ length: seconds * 50 }, (_, index) => second[index % 50])));
  songs[name] = { frequency, id, name, url: `https://www.youtube.com/watch?v=${id}` };
  videos[id] = { audio, ...video };
  publishVideos();
  return songs[name];
}
const calls = join(directory, 'yt-dlp-calls');
const publishVideos = () => { process.env.FAKE_YTDLP = JSON.stringify({ calls, videos }); };
writeFileSync(calls, '');
publishVideos();
const ytDlpCalls = () => readFileSync(calls, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));

/** Names of the songs in the last 200 ms sent to the voice channel. */
function hears(connection, packetCount = 10) {
  const decoder = new OpusScript(SAMPLE_RATE, 2, OpusScript.Application.AUDIO);
  // The first packets only warm up the decoder.
  const frames = connection.packets.slice(-packetCount - 3).filter(packet => packet.length > 3).map(packet => Buffer.from(decoder.decode(packet))).slice(3);
  decoder.delete();
  const pcm = Buffer.concat(frames);
  const count = pcm.length / 4;
  return Object.values(songs).filter(({ frequency }) => {
    let real = 0;
    let imaginary = 0;
    for (let i = 0; i < count; i++) {
      const angle = (2 * Math.PI * frequency * i) / SAMPLE_RATE;
      real += pcm.readInt16LE(i * 4) * Math.cos(angle);
      imaginary += pcm.readInt16LE(i * 4) * Math.sin(angle);
    }
    return count >= 960 * 5 && (2 * Math.hypot(real, imaginary)) / count > 500;
  }).map(({ name }) => name).sort();
}
const untilHears = (connection, names) => until(() => {
  if (String(hears(connection)) !== String(names)) return false;
  return true;
}, `The channel never heard [${names}]`);

const play = require('play-dl');
const youtube = play.default ?? play;
/** YouTube requests for the details of a video, in order. */
const lookups = [];
youtube.video_info = async url => {
  lookups.push(url);
  const song = Object.values(songs).find(({ id }) => url.includes(id));
  if (!song) throw new Error('Video unavailable');
  return { video_details: { durationRaw: '1:00', title: song.name, url: song.url } };
};
youtube.search = async query => Object.values(songs).filter(({ name }) => name === query).map(({ name, url }) => ({ durationRaw: '1:00', title: name, url }));

/** A Discord client in one guild, `10`, with the voice channels `20` and `21`. */
function makeClient() {
  const granted = new Set(['ViewChannel', 'Connect', 'Speak']);
  const makeChannel = (id, type = ChannelType.GuildVoice) => ({ id, members: new Map(), name: `Channel ${id}`, parentId: null, permissionsFor: () => ({ has: name => granted.has(name) }), position: Number(id), type });
  const channels = new Collection([['21', makeChannel('21')], ['20', makeChannel('20')], ['30', makeChannel('30', ChannelType.GuildText)]]);
  const find = cache => async id => cache.get(id) ?? Promise.reject(new Error('Unknown'));
  const guild = {
    available: true, channels: { cache: channels, fetch: find(channels) }, iconURL: () => null, id: '10', joinedTimestamp: 0, memberCount: 3,
    members: { fetch: async id => ({ voice: { channel: client.voiceOf.get(id) ?? null } }) }, name: 'Guild 10', voiceAdapterCreator: () => {},
  };
  const guilds = new Collection([['10', guild]]);
  const client = Object.assign(new EventEmitter(), {
    channels, granted, guild, guilds: { cache: guilds, fetch: find(guilds) }, ready: true, isReady() { return this.ready; },
    user: { id: '1', setActivity() {}, tag: 'Rato#0001' }, voiceOf: new Map(),
  });
  return client;
}

/** The whole API of the bot. `post` and `get` send the token. */
async function startBot(t) {
  const { registerApiRoutes } = require('../src/api/routes/index.ts');
  const { getQueue } = require('../src/music/queue-manager.ts');
  const client = makeClient();
  const app = require('fastify')();
  const routes = [];
  app.addHook('onRoute', ({ method, url }) => { for (const name of [method].flat()) if (name !== 'HEAD') routes.push({ method: name, url }); });
  await registerApiRoutes(app, { client });
  joins.length = 0;
  lookups.length = 0;
  t.after(async () => { getQueue('10')?.stop(); await app.close(); });
  const send = async (method, url, payload, headers = {}) => {
    const response = await app.inject({ headers: { authorization: `Bearer ${TOKEN}`, ...headers }, method, payload, url });
    const type = response.headers['content-type'] ?? '';
    return { body: type.includes('json') ? response.json() : response.rawPayload, headers: response.headers, status: response.statusCode };
  };
  const command = (name, body = {}) => send('POST', `/commands/${name}`, { guildId: '10', ...body });
  return {
    app, client, command, routes,
    get: (url, headers) => send('GET', url, undefined, headers),
    post: (url, body = {}, headers) => send('POST', url, body, headers),
    play: (name, body) => command('play', { link: songs[name]?.url ?? name, voiceChannelId: '20', ...body }),
    /** What the dashboard shows. */
    async state() {
      const { body } = await send('GET', '/guilds/10/playback');
      return { ...body, current: body.currentSong?.title ?? null, next: body.songs.map(({ title }) => title) };
    },
    get connection() { return joins.at(-1)?.connection; },
  };
}

module.exports = { addSong, directory, hears, joins, lookups, makeClient, makeConnection, songs, startBot, until, untilHears, videos, ytDlpCalls, publishVideos, youtube, FRAME_BYTES, TOKEN };
