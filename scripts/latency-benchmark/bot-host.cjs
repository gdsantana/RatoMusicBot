// Runs the real bot HTTP API and guild queue. Only Discord and YouTube are simulated.
// cwd must be apps/bot of the checkout under test; start with `node --import tsx`.
const { EventEmitter } = require('node:events');
const { Readable, PassThrough } = require('node:stream');
const { join } = require('node:path');
const { createRequire } = require('node:module');

const botRequire = createRequire(join(process.cwd(), 'package.json'));
const source = (path) => join(process.cwd(), 'src', path);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const { DISCORD_REST_MS, YOUTUBE_METADATA_MS, BENCH_GUILD_ID } = process.env;

const prism = botRequire('prism-media');
prism.opus.OggDemuxer = PassThrough;
prism.opus.WebmDemuxer = PassThrough;
prism.opus.Decoder = PassThrough;
const play = botRequire('play-dl');
const videoInfo = async (url) => {
  await wait(Number(YOUTUBE_METADATA_MS));
  return { video_details: { title: `Resolved ${url.slice(-11)}`, url, durationRaw: '3:00' } };
};
(play.default ?? play).video_info = videoInfo;
play.video_info = videoInfo;

const { StreamType } = botRequire('@discordjs/voice');
const { Collection, ChannelType } = botRequire('discord.js');
const streamPath = botRequire.resolve(source('music/youtube-stream.ts'));
const stream = { ...require(streamPath) };
stream.createDiscordYouTubeStream = async () => ({ type: StreamType.OggOpus, stream: new Readable({ read() { this.push(Buffer.alloc(3840)); } }) });
require.cache[streamPath].exports = stream;

const { createQueue } = require(source('music/queue-manager.ts'));
const { subscribeToGuildPlayback } = require(source('music/playback-sync.ts'));
const { registerApiRoutes } = require(source('api/routes/index.ts'));

const channel = { id: '200000000000000001', name: 'Music', type: ChannelType.GuildVoice, parentId: null, position: 0, members: new Map(), permissionsFor: () => ({ has: () => true }) };
const channelCache = new Collection([[channel.id, channel]]);
const guild = {
  id: BENCH_GUILD_ID, name: 'Bench guild', memberCount: 2, available: true, iconURL: () => null,
  channels: {
    cache: channelCache,
    async fetch(id) {
      if (id) return channelCache.get(id) ?? null;
      await wait(Number(DISCORD_REST_MS));
      return channelCache;
    }
  }
};
const guildCache = new Collection([[guild.id, guild]]);
const client = { isReady: () => true, user: { id: '1', tag: 'Bench#0001' }, guilds: { cache: guildCache, fetch: async (id) => guildCache.get(id) } };
const connection = Object.assign(new EventEmitter(), {
  state: { status: 'ready' }, destroy() {}, setSpeaking() {}, prepareAudioPacket() {}, dispatchAudio() {},
  subscribe(player) { return player.subscribe(this); }
});
const song = (title) => ({ title, url: `https://www.youtube.com/watch?v=${title.padEnd(11, '0')}`, duration: '3:00', requester: 'bench' });

(async () => {
  const queue = createQueue(guild.id, channel, connection);
  for (const title of ['Current', 'NextOne', 'NextTwo']) queue.addSong(song(title));
  const app = botRequire('fastify')();
  await registerApiRoutes(app, { client });
  await app.listen({ host: '127.0.0.1', port: Number(process.env.API_PORT) });
  while (queue.player.state.status !== 'playing') await wait(20);
  subscribeToGuildPlayback(guild.id, (snapshot) => process.send({
    type: 'snapshot', at: Number(process.hrtime.bigint()) / 1e6,
    snapshot: { soundpad: snapshot.soundpad, status: snapshot.status, loop: snapshot.loop, songs: snapshot.songs.map(({ title }) => title), mixer: snapshot.mixer && { id: snapshot.mixer.id, status: snapshot.mixer.status, tracks: snapshot.mixer.tracks.map(({ id, volume }) => ({ id, volume })) } }
  }));
  process.send({ type: 'ready', mixerId: queue.mixer.id, trackId: queue.mixer.tracks[0].id });
})().catch((error) => { console.error(error); process.exit(1); });
