const assert = require('node:assert/strict');
const test = require('node:test');
const { getYouTubeLiveId, getYouTubeVideoId } = require('../src/music/youtube-stream.ts');
const { getYouTubeVideoId: getPlaylistVideoId } = require('../../web/src/lib/playlists/youtube.ts');

test('links de lives preservam o ID no bot e nas playlists', () => {
  const id = 'pMsvr55cTZ0';
  for (const parse of [getYouTubeLiveId, getYouTubeVideoId, getPlaylistVideoId]) {
    assert.equal(parse(`https://www.youtube.com/live/${id}?si=shared`), id);
    assert.equal(parse(`https://m.youtube.com/live/${id}/#t=30`), id);
    assert.equal(parse(`https://example.com/live/${id}`), null);
    assert.equal(parse('https://youtube.com/live/incompleto'), null);
  }
  assert.equal(getYouTubeLiveId(`https://youtube.com/watch?v=${id}&list=PL123`), null);
  assert.equal(getYouTubeLiveId('musica ao vivo'), null);
});
