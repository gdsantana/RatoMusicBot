const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const { createQueue, getQueue } = require('../src/music/queue-manager.ts');
const { executeMixer } = require('../src/music/mixer-service.ts');
const { getGuildPlaybackSnapshot } = require('../src/music/playback-sync.ts');

function makeQueue(guildId) {
  const connection = new EventEmitter();
  connection.subscribe = () => ({});
  connection.destroy = () => {};
  const channel = { id: `voice-${guildId}` };
  return createQueue(guildId, channel, connection);
}

test('mixer start rejects invalid input before voice connection', async () => {
  const result = await executeMixer({}, 'mixer-start', {
    guildId: 'mixer-invalid', voiceChannelId: 'voice', tracks: [{ query: 'one', volume: 101 }]
  });

  assert.deepEqual(result, {
    ok: false, code: 'INVALID_TRACKS', message: 'Informe de uma a quatro tracks válidas com volume entre 0 e 100.'
  });
  assert.equal(getQueue('mixer-invalid'), undefined);
});

test('queue playback blocks mixer start and keeps queue snapshot mode', async () => {
  const queue = makeQueue('mixer-occupied');
  queue.currentSong = { title: 'Playing', url: 'https://example.test', duration: '1:00', requester: 'test' };

  const result = await executeMixer({}, 'mixer-start', {
    guildId: queue.guildId, voiceChannelId: 'voice',
    tracks: [{ query: 'one', volume: 50 }, { query: 'two', volume: 50 }]
  });

  assert.equal(result.ok, false);
  assert.equal(result.code, 'PLAYBACK_ACTIVE');
  const snapshot = getGuildPlaybackSnapshot(queue.guildId);
  assert.equal(snapshot.mode, 'queue');
  assert.equal(snapshot.mixer, null);
  queue.destroy();
});

test('queue keeps additions and loop changes while mixer mode is active', () => {
  const queue = makeQueue('mixer-guards');
  queue.mode = 'mixer';
  queue.mixer = { id: 'session', status: 'playing', tracks: [] };
  queue.currentSong = { title: 'Current', url: 'https://example.test/current', duration: '1:00', requester: 'test' };
  queue.setLoop('queue');
  const added = queue.addSong({ title: 'No', url: 'https://example.test', duration: '1:00', requester: 'test' });

  assert.equal(added, true);
  assert.equal(queue.songs.length, 1);
  assert.equal(queue.loop, 'queue');
  queue.destroy();
});

test('mixer commands publish volume and pause state to guild snapshots', async (t) => {
  const queue = makeQueue('mixer-state');
  const track = { id: 'track-a', song: { title: 'A', url: 'https://example.test/a', duration: '1:00', requester: 'test' }, targetGain: 0.5, muted: false, paused: false, ended: false };
  const calls = [];
  t.after(() => queue.destroy());
  queue.mode = 'mixer';
  queue.mixer = { id: 'session-a', status: 'playing', tracks: [] };
  queue.mixerSession = {
    tracks: new Map([[track.id, track]]),
    getSnapshot() { return [...this.tracks.values()].map(item => ({ id: item.id, song: item.song, volume: Math.round(item.targetGain * 100), muted: item.muted, paused: item.paused, status: item.paused ? 'paused' : 'playing' })); },
    setVolume(id, volume) { assert.equal(id, track.id); track.targetGain = volume / 100; },
    pause() { calls.push('pause'); },
    resume() { calls.push('resume'); },
    pauseTrack() {}, resumeTrack() {}, removeTrack() {}, setMuted() {}, stop() {}
  };
  queue.player = {
    state: { status: 'playing' },
    pause() { calls.push('player-pause'); this.state.status = 'paused'; return true; },
    unpause() { calls.push('player-resume'); this.state.status = 'playing'; return true; }
  };

  await executeMixer({}, 'mixer-volume', { guildId: queue.guildId, sessionId: 'session-a', trackId: track.id, volume: 25 });
  await executeMixer({}, 'mixer-pause', { guildId: queue.guildId, sessionId: 'session-a' });
  let snapshot = getGuildPlaybackSnapshot(queue.guildId);
  assert.equal(snapshot.mode, 'mixer');
  assert.equal(snapshot.mixer.tracks[0].volume, 25);
  assert.deepEqual(calls, ['player-pause', 'pause']);

  await executeMixer({}, 'mixer-resume', { guildId: queue.guildId, sessionId: 'session-a' });
  assert.deepEqual(calls, ['player-pause', 'pause', 'player-resume', 'resume']);
});
