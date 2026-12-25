const assert = require('node:assert/strict');
const test = require('node:test');
const { ChannelType, Collection } = require('discord.js');
const fastify = require('fastify');
const play = require('play-dl');

const requests = [];
let failing = false;
const target = play.default ?? play;
target.video_info = async (url) => {
  requests.push(url);
  if (failing) throw new Error('unavailable');
  return { video_details: { title: 'From YouTube', url, durationRaw: '3:00' } };
};
target.search = async () => [{ title: 'Found', url: 'https://www.youtube.com/watch?v=searchresul', durationRaw: '4:00' }];
const { prefetchSong, resolveSong } = require('../src/music/youtube-resolver.ts');

test('prefetch e play do mesmo vídeo fazem uma só requisição ao YouTube', async () => {
  requests.length = 0;
  prefetchSong('https://youtu.be/prefetched1');
  const [first, second] = await Promise.all([
    resolveSong('https://www.youtube.com/watch?v=prefetched1', 'a'),
    resolveSong('https://www.youtube.com/watch?v=prefetched1', 'b')
  ]);
  assert.equal(requests.length, 1);
  assert.equal(first.song.title, 'From YouTube');
  assert.notEqual(first.song, second.song);
  assert.deepEqual([first.song.requester, second.song.requester], ['a', 'b']);
  prefetchSong('texto qualquer');
  assert.equal(requests.length, 1);
});

test('falha ao resolver não fica em cache', async () => {
  failing = true;
  await assert.rejects(resolveSong('https://www.youtube.com/watch?v=failingvide', 'a'));
  failing = false;
  assert.equal((await resolveSong('https://www.youtube.com/watch?v=failingvide', 'a')).song.title, 'From YouTube');
});

test('metadados conhecidos e resultados de busca dispensam a consulta ao vídeo', async () => {
  requests.length = 0;
  const { song } = await resolveSong('https://www.youtube.com/watch?v=playlistite', 'a', { title: 'Saved', duration: '2:00' });
  assert.deepEqual([song.title, song.duration, song.url], ['Saved', '2:00', 'https://www.youtube.com/watch?v=playlistite']);
  assert.match(song.thumbnailUrl, /playlistite/);
  assert.equal((await resolveSong('uma busca', 'a')).song.title, 'Found');
  assert.equal(requests.length, 0);
});

test('canais de voz vêm do cache do gateway sem usar a API REST do Discord', async (t) => {
  const { registerGuildServerRoutes } = require('../src/api/routes/guilds.ts');
  const channel = { id: '2', name: 'Voz', type: ChannelType.GuildVoice, parentId: null, position: 0, members: new Map(), permissionsFor: () => ({ has: () => true }) };
  const channels = { cache: new Collection([['2', channel]]), fetch: () => { throw new Error('REST'); } };
  const app = fastify();
  t.after(() => app.close());
  await registerGuildServerRoutes(app, { client: { isReady: () => true, user: {}, guilds: { cache: new Collection([['1', { id: '1', channels }]]) } } });
  const response = await app.inject('/guilds/1/channels');
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(response.json().data.channels.map(({ name }) => name), ['Voz']);
});
