const test = require('node:test');
const assert = require('node:assert/strict');
const { addSong, joins, startBot, until, untilHears } = require('./support.cjs');

addSong('A', { frequency: 400 });
addSong('B', { frequency: 700 });
addSong('C', { frequency: 1100 });
addSong('D', { frequency: 1500 });
addSong('E', { frequency: 1900 });
addSong('blocked', { error: 'HTTP Error 403: Forbidden', fails: ['visionos'], frequency: 2300 });

const code = ({ body, status }) => [status, body.error?.code];
const tracks = ({ mixer }) => mixer.tracks.map(({ song, volume }) => [song.title, volume]);
/** `mix` sends a command to the session that the dashboard is showing. */
async function startMixer(t) {
  const bot = await startBot(t);
  return { ...bot, get connection() { return bot.connection; }, mix: async (name, body) => bot.command(`mixer-${name}`, { sessionId: (await bot.state()).mixer?.id, ...body }) };
}
const start = (bot, songs) => bot.command('mixer-start', { tracks: songs.map(([query, volume = 100]) => ({ query, volume })), voiceChannelId: '20' });

test('up to four songs play together, and each one is controlled by itself', async t => {
  const bot = await startMixer(t);
  assert.equal((await start(bot, [['A'], ['B', 50]])).status, 200);
  await untilHears(bot.connection, ['A', 'B']);
  const [a, b] = (await bot.state()).mixer.tracks.map(({ id }) => id);

  assert.equal((await bot.mix('volume', { trackId: b, volume: 0 })).status, 200);
  await untilHears(bot.connection, ['A']);
  assert.deepEqual(tracks(await bot.state()), [['A', 100], ['B', 0]]);
  await bot.mix('volume', { trackId: b, volume: 100 });
  await bot.mix('mute', { muted: true, trackId: a });
  await untilHears(bot.connection, ['B']);
  await bot.mix('mute', { muted: false, trackId: a });
  await bot.mix('pause', { trackId: a });
  await untilHears(bot.connection, ['B']);
  await bot.mix('resume', { trackId: a });
  await untilHears(bot.connection, ['A', 'B']);

  assert.equal((await bot.mix('add', { query: 'C' })).status, 200);
  await bot.play('D');
  assert.equal((await bot.mix('add', { queueIndex: 0, volume: 70 })).status, 200);
  await untilHears(bot.connection, ['A', 'B', 'C', 'D']);
  assert.deepEqual(code(await bot.mix('add', { query: 'E' })), [400, 'TRACK_LIMIT']);
  assert.deepEqual(tracks(await bot.state()), [['A', 100], ['B', 100], ['C', 100], ['D', 70]]);

  assert.equal((await bot.mix('pause')).status, 200);
  assert.deepEqual([(await bot.state()).status, code(await bot.mix('pause'))], ['paused', [400, 'MIXER_COMMAND_FAILED']]);
  assert.equal((await bot.mix('resume')).status, 200);
  assert.deepEqual([(await bot.state()).status, code(await bot.mix('resume'))], ['playing', [400, 'MIXER_COMMAND_FAILED']]);

  await bot.play('E');
  for (const { id } of (await bot.state()).mixer.tracks) await bot.mix('remove', { trackId: id });
  await untilHears(bot.connection, ['E']);
  assert.equal(joins.length, 1);
  assert.equal((await bot.mix('stop')).status, 200);
  assert.equal(bot.connection.state.status, 'destroyed');
});

test('a command from a dashboard that is out of date changes nothing', async t => {
  const bot = await startMixer(t);
  assert.deepEqual(code(await bot.mix('pause', { sessionId: 'old' })), [404, 'MIXER_NOT_ACTIVE']);
  await start(bot, [['A'], ['B']]);
  await untilHears(bot.connection, ['A', 'B']);
  const [{ id: trackId }] = (await bot.state()).mixer.tracks;
  for (const [name, body] of [['pause'], ['stop'], ['add', { query: 'C' }], ['remove', { trackId }], ['volume', { trackId, volume: 1 }]]) {
    assert.deepEqual(code(await bot.mix(name, { ...body, sessionId: 'old' })), [409, 'STALE_SESSION'], name);
  }
  const state = await bot.state();
  assert.deepEqual([state.status, tracks(state)], ['playing', [['A', 100], ['B', 100]]]);
});

test('an invalid request is refused before the bot joins, and never interrupts what is playing', async t => {
  const bot = await startMixer(t);
  const song = { query: 'A', volume: 50 };
  for (const body of [{ tracks: [] }, { tracks: Array(5).fill(song) }, { tracks: [{ query: 'A', volume: 101 }] }, { tracks: [{ query: 'A', volume: -1 }] }, { tracks: [{ query: ' ', volume: 50 }] }, { tracks: [song], voiceChannelId: undefined }]) {
    assert.equal((await bot.command('mixer-start', { voiceChannelId: '20', ...body })).status, 400, JSON.stringify(body));
  }
  assert.equal(joins.length, 0);
  assert.deepEqual(code(await start(bot, [['A'], ['blocked']])), [502, 'MIXER_START_FAILED']);
  assert.equal((await bot.state()).current, null);

  await bot.play('A');
  await untilHears(bot.connection, ['A']);
  assert.deepEqual(code(await start(bot, [['B'], ['C']])), [409, 'PLAYBACK_ACTIVE']);
  for (const body of [{ query: 'B', queueIndex: 0 }, {}, { query: ' ' }, { queueIndex: 0 }]) assert.equal((await bot.mix('add', body)).status, 400, JSON.stringify(body));
  assert.deepEqual(code(await bot.mix('add', { query: 'B', queueIndex: 0 })), [400, 'INVALID_REQUEST']);
  assert.deepEqual(tracks(await bot.state()), [['A', 100]]);
});

test('a queued song that fails to open goes back to its place', async t => {
  const bot = await startMixer(t);
  for (const name of ['A', 'B', 'blocked', 'C']) await bot.play(name);
  await untilHears(bot.connection, ['A']);
  assert.deepEqual(code(await bot.mix('add', { queueIndex: 1 })), [400, 'MIXER_COMMAND_FAILED']);
  assert.deepEqual((await bot.state()).next, ['B', 'blocked', 'C']);
  await untilHears(bot.connection, ['A']);
});

// The queue publishes the mixer as it was when the song failed, before the song was taken out of it.
test('a song that failed to open is not shown in the mixer', { todo: 'it stays there until the next change of the mixer' }, async t => {
  const bot = await startMixer(t);
  await bot.play('A');
  await untilHears(bot.connection, ['A']);
  await bot.mix('add', { query: 'blocked' });
  assert.deepEqual(tracks(await bot.state()), [['A', 100]]);
});

test('songs mixed together come back together when the queue repeats', async t => {
  const bot = await startMixer(t);
  for (const name of ['A', 'B', 'C']) await bot.play(name);
  await untilHears(bot.connection, ['A']);
  await bot.mix('add', { queueIndex: 0, volume: 35 });
  await bot.command('loop', { mode: 'queue' });
  await bot.command('skip');
  await untilHears(bot.connection, ['C']);
  assert.deepEqual((await bot.get('/guilds/10/queue')).body.data.songs.map(({ mix }) => mix.map(({ song }) => song.title)), [['A', 'B']]);
  await bot.command('skip');
  await until(async () => (await bot.state()).mixer?.tracks.length === 2);
  await untilHears(bot.connection, ['A', 'B']);
  const state = await bot.state();
  assert.deepEqual([tracks(state), state.next], [[['A', 100], ['B', 35]], ['C']]);
});
