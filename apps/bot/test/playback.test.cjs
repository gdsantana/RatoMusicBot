const test = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { TOKEN, addSong, directory, hears, joins, makeConnection, songs, startBot, until, untilHears } = require('./support.cjs');
const { getQueue } = require('../src/music/queue-manager.ts');

addSong('A', { frequency: 400 });
addSong('B', { frequency: 700 });
addSong('C', { frequency: 1100 });
addSong('short', { frequency: 1600, seconds: 0.5 });
addSong('blocked', { error: 'HTTP Error 403: Forbidden', fails: ['visionos'], frequency: 2000 });

test('a listening session, from the first song to the disconnection', async t => {
  const bot = await startBot(t);
  const first = await bot.play('A');
  assert.equal(first.status, 200);
  assert.equal(first.body.data.status, 'started');
  assert.deepEqual(joins.map(({ channelId, guildId }) => [guildId, channelId]), [['10', '20']]);
  await untilHears(bot.connection, ['A']);

  assert.equal((await bot.play('B')).body.data.status, 'queued');
  assert.equal((await bot.play('C')).body.data.status, 'queued');
  assert.equal(joins.length, 1, 'the bot stays in the same connection');
  let state = await bot.state();
  assert.deepEqual([state.status, state.current, state.next, state.voiceChannelId], ['playing', 'A', ['B', 'C'], '20']);
  const queue = await bot.get('/guilds/10/queue');
  assert.deepEqual([queue.body.data.currentSong.title, queue.body.data.songs.map(song => song.title)], ['A', ['B', 'C']]);

  assert.equal((await bot.command('pause')).status, 200);
  assert.equal((await bot.state()).status, 'paused');
  assert.equal((await bot.command('pause')).status, 409);
  // Discord gets a few packets of silence and then nothing.
  await new Promise(resolve => setTimeout(resolve, 200));
  const sent = bot.connection.packets.length;
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(bot.connection.packets.length, sent);
  assert.equal((await bot.command('resume')).status, 200);
  assert.equal((await bot.command('resume')).status, 409);
  await until(() => bot.connection.packets.length > sent + 15);
  assert.deepEqual(hears(bot.connection), ['A']);

  assert.equal((await bot.command('skip')).status, 200);
  await untilHears(bot.connection, ['B']);
  state = await bot.state();
  assert.deepEqual([state.status, state.current, state.next], ['playing', 'B', ['C']]);

  assert.equal((await bot.command('stop')).status, 200);
  assert.equal(bot.connection.state.status, 'destroyed');
  state = await bot.state();
  assert.deepEqual([state.status, state.current, state.next, state.voiceChannelId], ['idle', null, [], null]);
  for (const name of ['pause', 'resume', 'skip', 'stop']) assert.equal((await bot.command(name)).status, 404, name);
  assert.equal((await bot.command('loop', { mode: 'song' })).status, 404);
  assert.equal((await bot.get('/guilds/10/queue')).status, 404);
});

test('songs follow each other, and one that YouTube refuses does not stop the queue', async t => {
  const bot = await startBot(t);
  await bot.play('short');
  // The dashboard sends the ID that identifies this play in the logs.
  const playRequestId = '22222222-2222-4222-8222-222222222222';
  await bot.post('/commands/play', { guildId: '10', link: songs.blocked.url, voiceChannelId: '20' }, { 'x-play-request-id': playRequestId });
  await bot.play('B');
  await untilHears(bot.connection, ['short']);
  await untilHears(bot.connection, ['B']);
  const recorded = () => readdirSync(join(directory, 'logs')).flatMap(name => readFileSync(join(directory, 'logs', name), 'utf8').trim().split('\n').map(line => JSON.parse(line)));
  await until(() => recorded().some(log => log.play_request_id === playRequestId && log.level === 'error' && log.guild_id === '10'), 'the failure is not in the logs');
  const state = await bot.state();
  assert.deepEqual([state.status, state.current, state.next], ['playing', 'B', []]);
});

test('after the last song the bot stays in the channel, idle, and plays the next request there', async t => {
  const bot = await startBot(t);
  await bot.play('short');
  await untilHears(bot.connection, ['short']);
  await until(async () => (await bot.state()).status === 'idle');
  const state = await bot.state();
  assert.deepEqual([state.current, state.voiceChannelId], [null, '20']);
  assert.equal((await bot.play('A')).body.data.status, 'started');
  await untilHears(bot.connection, ['A']);
  assert.equal(joins.length, 1);
});

test('loop repeats the song or the whole queue, and a skip leaves a repeated song', async t => {
  const bot = await startBot(t);
  await bot.play('short');
  await bot.play('B');
  assert.equal((await bot.command('loop', { mode: 'song' })).status, 200);
  const revision = (await bot.state()).mixer?.id;
  await until(async () => { const { current, mixer, status } = await bot.state(); return status === 'playing' && current === 'short' && mixer.id !== revision; }, 'the song did not repeat');
  assert.deepEqual((await bot.state()).next, ['B']);
  await bot.command('skip');
  assert.equal((await until(async () => { const state = await bot.state(); return state.current && state; })).current, 'B');

  await bot.command('loop', { mode: 'queue' });
  await bot.play('C');
  await bot.command('skip');
  const state = await until(async () => { const value = await bot.state(); return value.current === 'C' && value; });
  assert.deepEqual([state.next, state.loop], [['B'], 'queue']);
  assert.equal((await bot.command('loop', { mode: 'forever' })).status, 400);
  assert.equal((await bot.state()).loop, 'queue');
});

test('the queue can be reordered, and an invalid position changes nothing', async t => {
  const bot = await startBot(t);
  for (const name of ['A', 'B', 'C', 'short']) await bot.play(name);
  await untilHears(bot.connection, ['A']);
  const next = async () => (await bot.state()).next;

  assert.equal((await bot.command('queue-move', { fromIndex: 0, toIndex: 2 })).body.data.song.title, 'B');
  assert.deepEqual(await next(), ['C', 'short', 'B']);
  assert.equal((await bot.command('queue-remove', { index: 1 })).body.data.song.title, 'short');
  assert.deepEqual(await next(), ['C', 'B']);
  for (const [name, body] of [['queue-move', { fromIndex: 0, toIndex: 2 }], ['queue-move', { fromIndex: 2, toIndex: 0 }], ['queue-move', { fromIndex: 1, toIndex: 1 }], ['queue-remove', { index: 2 }], ['queue-play-now', { index: 2 }]]) {
    assert.equal((await bot.command(name, body)).status, 400, `${name} ${JSON.stringify(body)}`);
  }
  assert.deepEqual(await next(), ['C', 'B']);

  assert.equal((await bot.command('queue-play-now', { index: 1 })).body.data.song.title, 'B');
  await untilHears(bot.connection, ['B']);
  const state = await bot.state();
  assert.deepEqual([state.current, state.next], ['B', ['C']]);
  await bot.command('stop');
  for (const [name, body] of [['queue-move', { fromIndex: 0, toIndex: 1 }], ['queue-remove', { index: 0 }], ['queue-play-now', { index: 0 }]]) assert.equal((await bot.command(name, body)).status, 404);
});

test('a refused play says why and leaves no connection behind', async t => {
  const bot = await startBot(t);
  const { client } = bot;
  const refused = async (code, status, body, name = 'A') => {
    const response = await bot.play(name, body);
    assert.deepEqual([response.status, response.body.error?.code], [status, code]);
    assert.equal(joins.length, 0, code);
  };
  await refused('EMPTY_QUERY', 400, {}, '  ');
  await refused('SONG_RESOLVE_FAILED', 400, {}, 'https://www.youtube.com/watch?v=unavailable');
  await refused('SONG_RESOLVE_FAILED', 400, {}, 'a search without results');
  await refused('GUILD_NOT_FOUND', 404, { guildId: '99' });
  await refused('VOICE_CHANNEL_NOT_FOUND', 404, { voiceChannelId: '99' });
  await refused('INVALID_VOICE_CHANNEL', 400, { voiceChannelId: '30' });
  for (const permission of ['ViewChannel', 'Connect', 'Speak']) {
    client.granted.delete(permission);
    await refused('MISSING_VOICE_PERMISSIONS', 403);
    client.granted.add(permission);
  }
  client.ready = false;
  await refused('BOT_NOT_READY', 503);
  client.ready = true;

  assert.equal((await bot.play('A')).status, 200);
  assert.equal((await bot.play('B', { voiceChannelId: '21' })).body.error.code, 'VOICE_CONNECTION_FAILED');
  assert.equal(joins.length, 1, 'people in the first channel keep their music');
  assert.deepEqual((await bot.state()).next, []);
});

test('an idle bot moves to the requested channel, and only leaves the old one after that', async t => {
  const bot = await startBot(t);
  const joined = await bot.post('/guilds/10/channels/20/join');
  assert.deepEqual([joined.status, joined.body.data.channelName], [200, 'Channel 20']);
  const [{ connection: old }] = joins;
  assert.equal((await bot.post('/guilds/10/channels/20/join')).status, 200);
  assert.equal(joins.length, 1);
  assert.equal((await bot.post('/guilds/10/channels/21/join')).status, 200);
  assert.equal(old.state.status, 'destroyed');
  assert.equal((await bot.state()).voiceChannelId, '21');
  await bot.play('A', { voiceChannelId: '21' });
  await untilHears(bot.connection, ['A']);
  assert.equal((await bot.post('/guilds/10/channels/20/join')).status, 409);
  assert.equal((await bot.post('/guilds/10/channels/30/join')).status, 400);
});

test('the bot leaves after five minutes without use', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'log', () => {});
  const bot = await startBot(t);
  await bot.post('/guilds/10/channels/20/join');
  t.mock.timers.tick(4 * 60_000);
  assert.equal(getQueue('10').playEffect('horn', Buffer.alloc(3840)).ok, true);
  t.mock.timers.tick(4 * 60_000);
  assert.equal((await bot.state()).voiceChannelId, '20', 'a sound effect counts as use');
  t.mock.timers.tick(60_000);
  assert.equal(bot.connection.state.status, 'destroyed');
  assert.equal((await bot.state()).voiceChannelId, null);
});

test('a short network failure keeps the queue, and a kick clears it', async t => {
  const bot = await startBot(t);
  await bot.play('A');
  await bot.play('B');
  await untilHears(bot.connection, ['A']);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { connection } = bot;
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(setImmediate); };

  connection.become('disconnected');
  connection.become('connecting');
  await settle();
  t.mock.timers.tick(5000);
  await settle();
  assert.deepEqual((await bot.state()).next, ['B']);

  connection.become('disconnected');
  await settle();
  t.mock.timers.tick(4999);
  await settle();
  assert.deepEqual((await bot.state()).next, ['B']);
  t.mock.timers.tick(1);
  await settle();
  const state = await bot.state();
  assert.deepEqual([state.current, state.next, state.voiceChannelId], [null, [], null]);
});

test('the end of an old connection does not take the new one down', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const bot = await startBot(t);
  await bot.post('/guilds/10/channels/20/join');
  await bot.post('/guilds/10/channels/21/join');
  joins[0].connection.become('disconnected');
  await new Promise(setImmediate);
  t.mock.timers.tick(5000);
  for (let i = 0; i < 5; i++) await new Promise(setImmediate);
  assert.equal((await bot.state()).voiceChannelId, '21');
});

test('dashboards receive the current state on connecting and then every change', async t => {
  const bot = await startBot(t);
  await bot.play('A');
  await bot.app.listen({ host: '127.0.0.1', port: 0 });
  const controller = new AbortController();
  const response = await fetch(`http://127.0.0.1:${bot.app.server.address().port}/guilds/10/playback/events`, { headers: { authorization: `Bearer ${TOKEN}` }, signal: controller.signal });
  assert.match(response.headers.get('content-type'), /^text\/event-stream/);
  const events = [];
  const reading = (async () => {
    let text = '';
    for await (const chunk of response.body) {
      text += Buffer.from(chunk);
      const blocks = text.split('\n\n');
      text = blocks.pop();
      events.push(...blocks.filter(block => block.includes('event: snapshot')).map(block => JSON.parse(block.match(/^data: (.*)$/m)[1])));
    }
  })().catch(() => {});
  assert.equal((await until(() => events[0])).currentSong.title, 'A');
  await bot.play('B');
  await until(() => events.at(-1).songs[0]?.title === 'B');
  await bot.command('loop', { mode: 'queue' });
  await until(() => events.at(-1).loop === 'queue');
  await bot.command('stop');
  const last = await until(() => events.at(-1).voiceChannelId === null && events.at(-1));
  assert.deepEqual([last.status, last.currentSong, last.songs], ['idle', null, []]);
  const order = events.map(({ epoch, revision }) => epoch * 1e6 + revision);
  assert.deepEqual(order, [...new Set(order)].sort((a, b) => a - b), 'the dashboard drops states that are out of order');
  controller.abort();
  await reading;
});

test('a replaced queue does not overwrite the state of the new one', () => {
  const { createQueue } = require('../src/music/queue-manager.ts');
  const { getGuildPlaybackSnapshot } = require('../src/music/playback-sync.ts');
  const old = createQueue('replaced', { id: 'old' }, makeConnection());
  const current = createQueue('replaced', { id: 'new' }, makeConnection());
  old.stop();
  assert.equal(getGuildPlaybackSnapshot('replaced').voiceChannelId, 'new');
  assert.equal(getQueue('replaced'), current);
  current.stop();
});

test('every route but the health check refuses requests without the right token', async t => {
  const bot = await startBot(t);
  const open = [];
  for (const { method, url } of bot.routes) {
    const path = url.replace(/:\w+/g, '10');
    for (const authorization of [undefined, 'Bearer wrong-token', 'Bearer test-tokem', TOKEN]) {
      const { statusCode } = await bot.app.inject({ headers: authorization && { authorization }, method, url: path });
      if (statusCode !== 401) open.push(`${method} ${url}`);
    }
  }
  assert.ok(bot.routes.length > 30, `only ${bot.routes.length} routes were checked`);
  assert.deepEqual([...new Set(open)], ['GET /health']);
  assert.deepEqual((await bot.get('/health')).body, { bot: { ready: true, user: 'Rato#0001' }, ok: true });
  bot.client.ready = false;
  assert.equal((await bot.get('/health')).status, 503);
});

// The validation error does not fit the 400 response schema of these routes, so Fastify fails to send it.
test('an invalid request is answered with 400', { todo: 'play, join and queue-* answer 500' }, async t => {
  const bot = await startBot(t);
  const answers = [await bot.command('play'), await bot.post('/guilds/10/channels/20/join', []), await bot.command('queue-remove', { index: -1 }), await bot.command('queue-move'), await bot.command('queue-play-now', { index: 'x' })];
  assert.deepEqual(answers.map(({ status }) => status), Array(5).fill(400));
});
