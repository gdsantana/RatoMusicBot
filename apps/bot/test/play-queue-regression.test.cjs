const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const { createQueue } = require('../src/music/queue-manager.ts');
const resolverPath = require.resolve('../src/music/youtube-resolver.ts');
const voicePath = require.resolve('../src/music/voice-connection-service.ts');
const originalResolver = require.cache[resolverPath];
const originalVoice = require.cache[voicePath];

test('play adds to an active queue instead of rejecting current playback', async () => {
  const queue = createQueue('play-regression', { id: 'voice' }, Object.assign(new EventEmitter(), {
    subscribe: () => ({}), destroy() {}
  }));
  queue.currentSong = { title: 'Current', url: 'https://example.test/current', duration: '1:00', requester: 'test' };
  require.cache[resolverPath] = { id: resolverPath, filename: resolverPath, loaded: true, exports: {
    resolveSong: async () => ({ song: { title: 'Next', url: 'https://example.test/next', duration: '1:00', requester: 'test' }, warnings: [] })
  } };
  require.cache[voicePath] = { id: voicePath, filename: voicePath, loaded: true, exports: {
    connectToVoiceChannelById: async () => ({ queue }), VoiceConnectionServiceError: class extends Error {}
  } };
  delete require.cache[require.resolve('../src/music/play-service.ts')];

  try {
    const { executePlay } = require('../src/music/play-service.ts');
    const result = await executePlay({ client: {}, guildId: queue.guildId, voiceChannelId: 'voice', query: 'next', requester: 'test' });

    assert.equal(result.ok, true);
    assert.equal(result.status, 'queued');
    assert.equal(queue.songs.length, 1);
    assert.equal(queue.songs[0].title, 'Next');
  } finally {
    queue.destroy();
    delete require.cache[require.resolve('../src/music/play-service.ts')];
    if (originalResolver) require.cache[resolverPath] = originalResolver; else delete require.cache[resolverPath];
    if (originalVoice) require.cache[voicePath] = originalVoice; else delete require.cache[voicePath];
  }
});
