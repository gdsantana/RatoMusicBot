const test = require('node:test');
const assert = require('node:assert/strict');
const { call, db, hosts, people, reset, signIn, signedOut, uuid } = require('./support.cjs');
const { getYouTubeVideoId } = require('../src/lib/playlists/youtube.ts');
const { warmPlaylists } = require('../src/lib/playlists/queries.ts');

const base = '../src/app/api/playlists';
const routes = {
  list: require(`${base}/route.ts`),
  playlist: require(`${base}/[playlistId]/route.ts`),
  items: require(`${base}/[playlistId]/items/route.ts`),
  item: require(`${base}/[playlistId]/items/[itemId]/route.ts`),
  collaborators: require(`${base}/[playlistId]/collaborators/route.ts`),
  collaborator: require(`${base}/[playlistId]/collaborators/[userId]/route.ts`),
};
const [playlistId, otherId, itemId, otherItemId] = [uuid(10), uuid(11), uuid(20), uuid(21)];
const roles = { owner: 'ana', editor: 'bia', viewer: 'caio', stranger: 'davi' };
let browsers;
const as = (role, route, method, { body, query, raw, ...params } = {}) =>
  call(browsers[role], routes[route][method], { body, params: { playlistId, ...params }, raw, url: `https://rato.test/?${new URLSearchParams(query)}` });

const videoId = 'aaaaaaaaaaa';
const youtubeUrl = `https://youtu.be/${videoId}`;
/** A YouTube page has other scripts around the details, with braces inside strings. */
const watchPage = details => new Response(`<script>var ytInitialPlayerResponse = ${JSON.stringify({ note: 'a } \\" {', videoDetails: details })};var other = {};</script>`);
const row = (id, fields) => ({ created_at: '2026-01-01', id, updated_at: '2026-01-01', ...fields });
const song = (id, playlist_id, name, position = 0) => row(id, { added_by: null, duration: '1:00', name, playlist_id, position, thumbnail_url: 't', youtube_url: youtubeUrl, youtube_video_id: videoId });

async function prepare() {
  await reset();
  db.tables.playlists = [
    row(playlistId, { description: null, items_count: 1, name: 'Shared', owner_id: people.ana, visibility: 'private' }),
    row(otherId, { description: null, items_count: 1, name: 'Private', owner_id: people.davi, visibility: 'private' }),
  ];
  db.tables.playlist_collaborators = ['editor', 'viewer'].map(role => ({ created_at: '', playlist_id: playlistId, role, user_id: people[roles[role]] }));
  db.tables.playlist_items = [song(itemId, playlistId, 'Song'), song(otherItemId, otherId, 'Secret')];
  hosts['www.youtube.com'] = () => watchPage({ lengthSeconds: '60', title: 'New' });
  browsers = Object.fromEntries(Object.entries(roles).map(([role, name]) => [role, signIn(name)]));
}
test.beforeEach(async t => { t.mock.method(console, 'warn', () => {}); await prepare(); });
const names = ({ data }) => (data.items ?? data.playlists).map(({ name }) => name);

test('each person reads only their playlists, with their role, from memory or from the database', async () => {
  for (const source of ['memory', 'database']) {
    await prepare();
    // The playlists stay in memory only when they fit in one response.
    if (source === 'database') db.maxRows = 1;
    else await warmPlaylists();
    for (const role of ['owner', 'editor', 'viewer']) {
      const { data } = await as(role, 'list', 'GET');
      assert.deepEqual(data.playlists.map(({ access, id }) => ({ access, id })), [{ access: role, id: playlistId }], source);
      const items = await as(role, 'items', 'GET');
      assert.deepEqual([items.data.access, names(items)], [role, ['Song']], source);
      assert.equal((await as(role, 'playlist', 'GET')).data.playlist.access, role);
      for (const route of ['items', 'playlist']) assert.equal((await as(role, route, 'GET', { playlistId: otherId })).status, 404);
    }
    assert.deepEqual(names(await as('stranger', 'list', 'GET')), ['Private']);
    const denied = await as('stranger', 'items', 'GET');
    assert.deepEqual([denied.status, denied.data], [404, undefined]);
  }
});

const newUser = uuid(9);
const actions = [
  // [description, route, method, input, success status, people allowed]
  ['add a song', 'items', 'POST', { body: { youtubeUrl } }, 201, ['owner', 'editor']],
  ['remove a song', 'item', 'DELETE', { itemId }, 200, ['owner', 'editor']],
  ['edit the playlist', 'playlist', 'PATCH', { body: { name: 'Renamed' } }, 200, ['owner']],
  ['delete the playlist', 'playlist', 'DELETE', {}, 200, ['owner']],
  ['list collaborators', 'collaborators', 'GET', {}, 200, ['owner']],
  ['add a collaborator', 'collaborators', 'POST', { body: { role: 'editor', userId: newUser } }, 201, ['owner']],
  ['change a collaborator', 'collaborator', 'PATCH', { body: { role: 'editor' }, userId: people.caio }, 200, ['owner']],
  ['remove a collaborator', 'collaborator', 'DELETE', { userId: people.caio }, 200, ['owner']],
];
test('each role changes only what it may, and a refusal writes nothing', async () => {
  for (const [description, route, method, input, success, allowed] of actions) {
    for (const role of Object.keys(roles)) {
      await prepare();
      const { status } = await as(role, route, method, input);
      const expected = allowed.includes(role) ? success : role === 'stranger' ? 404 : 403;
      assert.equal(status, expected, `${role}: ${description}`);
      if (expected !== success) assert.equal(db.writes.length, 0, `${role}: ${description}`);
    }
  }
});

test('without a session or platform access no playlist route answers', async () => {
  browsers.nobody = signedOut();
  browsers.outsider = signIn('eva');
  for (const [, route, method, input] of [...actions, ['', 'list', 'GET'], ['', 'list', 'POST', { body: { name: 'x' } }], ['', 'items', 'GET'], ['', 'playlist', 'GET']]) {
    assert.deepEqual([(await as('nobody', route, method, input)).status, (await as('outsider', route, method, input)).status], [401, 403], `${method} ${route}`);
  }
  assert.equal(db.writes.length, 0);
});

test('a playlist is created, filled, renamed, shared and deleted', async () => {
  assert.deepEqual(names(await as('owner', 'list', 'GET')), ['Shared']);
  const created = await as('owner', 'list', 'POST', { body: { description: ' Party ', name: '  Friday  ' } });
  assert.equal(created.status, 201);
  const { access, description, id, itemsCount, name, ownerId, visibility } = created.data.playlist;
  assert.deepEqual({ access, description, itemsCount, name, ownerId, visibility }, { access: 'owner', description: 'Party', itemsCount: 0, name: 'Friday', ownerId: people.ana, visibility: 'private' });
  const mine = { playlistId: id };
  assert.deepEqual(names(await as('owner', 'list', 'GET')), ['Friday', 'Shared']);

  hosts['www.youtube.com'] = () => watchPage({ lengthSeconds: '3723', thumbnail: { thumbnails: [{ url: 'small' }, { url: 'large' }] }, title: 'Long "mix"' });
  const { item } = (await as('owner', 'items', 'POST', { ...mine, body: { youtubeUrl } })).data;
  assert.deepEqual([item.name, item.duration, item.thumbnailUrl, item.position, item.addedBy], ['Long "mix"', '1:02:03', 'large', 0, people.ana]);
  hosts['www.youtube.com'] = () => watchPage({ lengthSeconds: '65', title: 'Short' });
  const second = (await as('owner', 'items', 'POST', { ...mine, body: { youtubeUrl } })).data.item;
  assert.deepEqual([second.duration, second.position], ['1:05', 1]);
  assert.deepEqual(names(await as('owner', 'items', 'GET', mine)), ['Long "mix"', 'Short']);
  const count = async () => (await as('owner', 'list', 'GET')).data.playlists.find(playlist => playlist.id === id).itemsCount;
  assert.equal(await count(), 2);

  assert.equal((await as('owner', 'item', 'DELETE', { ...mine, itemId: item.id })).status, 200);
  assert.deepEqual([names(await as('owner', 'items', 'GET', mine)), await count()], [['Short'], 1]);
  assert.equal((await as('owner', 'items', 'POST', { ...mine, body: { youtubeUrl } })).data.item.position, 2, 'a new song goes to the end');

  const changed = await as('owner', 'playlist', 'PATCH', { ...mine, body: { description: null, visibility: 'shared' } });
  assert.deepEqual([changed.data.playlist.name, changed.data.playlist.description, changed.data.playlist.visibility], ['Friday', null, 'shared']);
  assert.equal((await as('stranger', 'items', 'GET', mine)).status, 404, 'only collaborators see a shared playlist');
  await as('owner', 'collaborators', 'POST', { ...mine, body: { role: 'viewer', userId: people.davi } });
  assert.deepEqual(names(await as('stranger', 'items', 'GET', mine)), ['Short', 'Short']);
  assert.deepEqual((await as('owner', 'collaborators', 'GET', mine)).data.collaborators.map(({ role, userId }) => [role, userId]), [['viewer', people.davi]]);

  assert.equal((await as('owner', 'playlist', 'DELETE', mine)).status, 200);
  assert.deepEqual(names(await as('owner', 'list', 'GET')), ['Shared']);
});

test('changes to a collaborator are effective at once, even for songs in memory', async () => {
  assert.equal((await as('viewer', 'items', 'GET')).status, 200);
  assert.equal((await as('viewer', 'items', 'POST', { body: { youtubeUrl } })).status, 403);
  await as('owner', 'collaborator', 'PATCH', { body: { role: 'editor' }, userId: people.caio });
  assert.equal((await as('viewer', 'items', 'GET')).data.access, 'editor');
  assert.equal((await as('viewer', 'items', 'POST', { body: { youtubeUrl } })).status, 201);
  await as('owner', 'collaborator', 'DELETE', { userId: people.caio });
  assert.equal((await as('viewer', 'items', 'GET')).status, 404);
  assert.deepEqual(names(await as('viewer', 'list', 'GET')), []);
  assert.equal((await as('owner', 'collaborator', 'DELETE', { userId: people.caio })).status, 404);
});

test('a song of another playlist cannot be removed through your own', async () => {
  assert.equal((await as('owner', 'item', 'DELETE', { itemId: otherItemId })).status, 404);
  assert.ok(db.tables.playlist_items.some(({ id }) => id === otherItemId));
});

test('long lists are searched and read in pages, from memory or from the database', async () => {
  for (const source of ['memory', 'database']) {
    await prepare();
    db.tables.playlist_items = Array.from({ length: 5 }, (_, index) => song(uuid(30 + index), playlistId, `Song ${index}`, index));
    db.tables.playlists.push(...['Rock', 'Rock 2', 'Jazz'].map((name, index) => row(uuid(40 + index), { items_count: 0, name, owner_id: people.ana, updated_at: `2026-02-0${3 - index}` })));
    if (source === 'database') globalThis.__ratoPlaylists.library.set('library', null);
    const page = async (route, query) => { const result = await as('owner', route, 'GET', { query }); return [names(result), result.data.pagination.hasMore]; };
    assert.deepEqual(await page('items', { limit: 2 }), [['Song 0', 'Song 1'], true], source);
    assert.deepEqual(await page('items', { limit: 2, offset: 4 }), [['Song 4'], false], source);
    assert.deepEqual(await page('items', { limit: 5 }), [['Song 0', 'Song 1', 'Song 2', 'Song 3', 'Song 4'], false], source);
    assert.deepEqual(await page('items', { search: ' song 3 ' }), [['Song 3'], false], source);
    assert.deepEqual(await page('list', { limit: 1, search: 'rock' }), [['Rock'], true], source);
    assert.deepEqual(await page('list', { limit: 1, offset: 1, search: 'rock' }), [['Rock 2'], false], source);
    assert.equal((await as('owner', 'items', 'GET', { query: { limit: 'x', offset: '-1' } })).data.pagination.limit, 50);
    assert.equal((await as('owner', 'items', 'GET', { query: { limit: 1000 } })).data.pagination.limit, 100);
  }
});

test('invalid data is refused without writing anything', async () => {
  const cases = [
    ['list', 'POST', { body: { name: '  ' } }], ['list', 'POST', { body: { name: 5 } }], ['list', 'POST', { body: '{', raw: true }],
    ['playlist', 'PATCH', { body: {} }], ['playlist', 'PATCH', { body: { owner_id: people.bia } }],
    ['items', 'POST', { body: {} }], ['items', 'POST', { body: { youtubeUrl: 'https://example.com/watch?v=aaaaaaaaaaa' } }],
    ['collaborators', 'POST', { body: { role: 'editor', userId: 'x' } }], ['collaborators', 'POST', { body: { role: 'owner', userId: newUser } }], ['collaborators', 'POST', { body: { role: 'editor', userId: people.ana } }],
    ['collaborator', 'PATCH', { body: { role: 'owner' }, userId: people.caio }], ['collaborator', 'DELETE', { userId: 'x' }], ['item', 'DELETE', { itemId: 'x' }],
    ...[['playlist', 'GET'], ['playlist', 'PATCH'], ['playlist', 'DELETE'], ['items', 'GET'], ['items', 'POST'], ['item', 'DELETE'], ['collaborators', 'GET'], ['collaborators', 'POST'], ['collaborator', 'DELETE']].map(([route, method]) => [route, method, { ...(method !== 'GET' && { body: {} }), itemId, playlistId: 'x', userId: people.caio }]),
  ];
  for (const [route, method, input] of cases) assert.equal((await as('owner', route, method, input)).status, 400, `${method} ${route} ${JSON.stringify(input)}`);
  assert.equal(db.writes.length, 0);
  const { data } = await as('owner', 'list', 'POST', { body: { name: 'x'.repeat(200) } });
  assert.equal(data.playlist.name.length, 120);
});

test('a failure of the database is an error, not an empty list', async () => {
  db.down.add('playlists');
  for (const [route, method, input] of [['list', 'GET'], ['list', 'POST', { body: { name: 'x' } }]]) assert.equal((await as('owner', route, method, input)).status, 500);
  db.down.clear();
  globalThis.__ratoPlaylists.library.clear();
  db.down.add('playlist_collaborators');
  for (const [route, method, input] of [['collaborators', 'GET'], ['collaborators', 'POST', { body: { role: 'viewer', userId: newUser } }], ['collaborator', 'PATCH', { body: { role: 'editor' }, userId: people.caio }], ['collaborator', 'DELETE', { userId: people.caio }]]) assert.equal((await as('owner', route, method, input)).status, 500, `${method} ${route}`);
  db.down.clear();
  db.down.add('playlist_items');
  for (const [route, method, input] of [['items', 'GET'], ['items', 'POST', { body: { youtubeUrl } }], ['item', 'DELETE', { itemId }]]) assert.equal((await as('owner', route, method, input)).status, 500, `${method} ${route}`);
});

test('a video link is recognized in every form, and has a title even when YouTube does not answer', async () => {
  for (const link of [`https://youtu.be/${videoId}?si=x`, `https://www.youtube.com/watch?v=${videoId}&list=PL1`, `https://music.youtube.com/watch?v=${videoId}`, `https://youtube.com/shorts/${videoId}`, `https://www.youtube.com/embed/${videoId}`, `https://www.youtube.com/live/${videoId}?si=shared`, `https://m.youtube.com/live/${videoId}/#t=30`]) assert.equal(getYouTubeVideoId(link), videoId, link);
  for (const link of ['a song', 'https://youtube.com/', 'https://youtube.com/live/short', `https://example.com/live/${videoId}`, 'https://youtu.be/']) assert.equal(getYouTubeVideoId(link), null, link);

  const add = async () => { const { duration, name, thumbnailUrl } = (await as('owner', 'items', 'POST', { body: { youtubeUrl } })).data.item; return [name, duration, thumbnailUrl]; };
  hosts['www.youtube.com'] = ({ url }) => url.pathname === '/oembed' ? Response.json({ thumbnail_url: 'oembed.jpg', title: 'From oEmbed' }) : new Response('<html>consent</html>');
  assert.deepEqual(await add(), ['From oEmbed', null, 'oembed.jpg']);
  hosts['www.youtube.com'] = () => new Response(null, { status: 429 });
  assert.deepEqual(await add(), [`YouTube video ${videoId}`, null, `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`]);
});
