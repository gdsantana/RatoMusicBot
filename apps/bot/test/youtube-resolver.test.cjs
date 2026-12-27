const assert = require('node:assert/strict');
const test = require('node:test');
const { addSong, lookups, songs, startBot, youtube } = require('./support.cjs');

for (const name of ['prefetched', 'retried', 'saved', 'listed']) addSong(name, { frequency: 400, seconds: 1 });
const watch = (name) => `https://www.youtube.com/watch?v=${songs[name].id}`;

test('a song loaded in advance starts without another request to YouTube', async (t) => {
  const bot = await startBot(t);
  assert.equal((await bot.command('prefetch', { link: `https://youtu.be/${songs.prefetched.id}` })).status, 202);
  assert.equal(lookups.length, 1, 'it is loaded before the click');
  const [first, second] = await Promise.all([bot.play('prefetched'), bot.play('prefetched')]);
  assert.deepEqual([first.body.data.song.title, second.body.data.song.title], ['prefetched', 'prefetched']);
  assert.equal(lookups.length, 1);
  assert.equal((await bot.command('prefetch', { link: 'a search' })).status, 202);
  assert.equal(lookups.length, 1);
});

test('a video that failed to load can be tried again', async (t) => {
  const bot = await startBot(t);
  const load = youtube.video_info;
  t.after(() => { youtube.video_info = load; });
  youtube.video_info = async () => { throw new Error('YouTube is down'); };
  const failed = await bot.play('retried');
  assert.deepEqual([failed.status, failed.body.error.code], [400, 'SONG_RESOLVE_FAILED']);
  youtube.video_info = load;
  assert.equal((await bot.play('retried')).status, 200);
});

test('a song saved in a playlist, or found by a search, needs no request for its details', async (t) => {
  const bot = await startBot(t);
  const { body } = await bot.play('saved', { metadata: { duration: '2:00', title: 'My title' } });
  assert.deepEqual([body.data.song.title, body.data.song.duration, body.data.song.url], ['My title', '2:00', watch('saved')]);
  assert.match((await bot.state()).currentSong.thumbnailUrl, new RegExp(songs.saved.id));
  assert.equal((await bot.command('play', { link: 'listed', voiceChannelId: '20' })).body.data.song.url, watch('listed'));
  assert.equal(lookups.length, 0);
});

test('a link of a YouTube playlist adds its first song, with a warning', async (t) => {
  const bot = await startBot(t);
  const load = youtube.playlist_info;
  t.after(() => { youtube.playlist_info = load; });
  let videos = [{ durationRaw: '1:00', title: 'listed', url: watch('listed') }, { durationRaw: '1:00', title: 'saved', url: watch('saved') }];
  youtube.playlist_info = async () => ({ all_videos: async () => videos });
  const playlist = 'https://www.youtube.com/playlist?list=PLaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const { body } = await bot.play(playlist);
  assert.deepEqual([body.data.song.title, body.data.warnings.length], ['listed', 1]);
  assert.deepEqual((await bot.state()).next, []);
  videos = [];
  assert.equal((await bot.play(playlist)).status, 400);
});
