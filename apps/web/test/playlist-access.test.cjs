const test = require('node:test');
const assert = require('node:assert/strict');

// The real routes run over tables in memory.
const state = { user: '', tables: {}, writes: 0, libraryFits: true };
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const people = { owner: uuid(1), editor: uuid(2), viewer: uuid(3), stranger: uuid(4) };
const playlistId = uuid(10);
const otherId = uuid(11);
const itemId = uuid(20);
const otherItemId = uuid(21);

const canRead = (playlist, user) => playlist && (playlist.owner_id === user ||
  state.tables.playlist_collaborators.some(row => row.playlist_id === playlist.id && row.user_id === user));
/** Reads of a user follow the policies of 0003_user_playlists.sql. Writes do not, so only the routes can refuse them. */
const visible = (table, user) => state.tables[table].filter(row => {
  if (!user) return true;
  if (table === 'playlist_collaborators') return row.user_id === user;
  return canRead(table === 'playlists' ? row : state.tables.playlists.find(({ id }) => id === row.playlist_id), user);
});
const createClient = user => ({ from(table) {
  const filters = [];
  let range = [0, Infinity];
  let write;
  const matches = () => (write ? state.tables[table] : visible(table, user)).filter(row => filters.every(([key, value]) => row[key] === value));
  const embed = row => table !== 'playlists' ? { ...row }
    : { ...row, playlist_collaborators: visible('playlist_collaborators', user).filter(({ playlist_id }) => playlist_id === row.id) };
  const run = () => {
    if (write) { state.writes++; return write(); }
    const rows = matches();
    return { count: table === 'playlists' && !user && !state.libraryFits ? rows.length + 1 : rows.length, rows: rows.slice(range[0], range[1] + 1).map(embed) };
  };
  const many = async () => { const { count, rows } = run(); return { count, data: rows, error: null }; };
  const one = async () => ({ data: run().rows[0] ?? null, error: null });
  const insert = row => { write = () => { const saved = { id: uuid(100 + state.writes), ...row }; state.tables[table].push(saved); return { rows: [saved] }; }; return query; };
  const query = {
    select: () => query,
    order: () => query,
    limit: () => query,
    ilike: () => query,
    eq: (key, value) => { if (!key.includes('.')) filters.push([key, value]); return query; },
    range: (from, to) => { range = [from, to]; return query; },
    insert,
    upsert: insert,
    update: changes => { write = () => ({ rows: matches().map(row => Object.assign(row, changes)) }); return query; },
    delete: () => { write = () => { const rows = matches(); state.tables[table] = state.tables[table].filter(row => !rows.includes(row)); return { rows }; }; return query; },
    single: one,
    maybeSingle: one,
    then: (resolve, reject) => many().then(resolve, reject),
  };
  return query;
} });
const stub = (path, exports) => {
  const filename = require.resolve(path);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
stub('../src/lib/auth/permissions.ts', { requirePlatformAccess: async () => ({ ok: true, context: { supabase: createClient(state.user), user: { id: state.user } } }) });
stub('../src/lib/supabase/admin.ts', { createSupabaseAdminClient: () => createClient() });
stub('../src/lib/playlists/youtube.ts', { getYouTubeVideoId: () => 'aaaaaaaaaaa', resolveYouTubeVideoMetadata: async () => ({ duration: '1:00', thumbnailUrl: 'http://test/t.jpg', title: 'New' }) });

const base = '../src/app/api/playlists';
const routes = {
  list: require(`${base}/route.ts`),
  playlist: require(`${base}/[playlistId]/route.ts`),
  items: require(`${base}/[playlistId]/items/route.ts`),
  item: require(`${base}/[playlistId]/items/[itemId]/route.ts`),
  collaborators: require(`${base}/[playlistId]/collaborators/route.ts`),
  collaborator: require(`${base}/[playlistId]/collaborators/[userId]/route.ts`),
};
const call = async (person, route, method, { body, ...params } = {}) => {
  state.user = people[person];
  const response = await routes[route][method](
    new Request('http://test/', { method, ...(body && { body: JSON.stringify(body) }) }),
    { params: Promise.resolve({ playlistId, ...params }) },
  );
  return { status: response.status, ...(await response.json()) };
};

const reset = () => {
  const playlist = (id, owner_id, name) => ({ id, owner_id, name, description: null, visibility: 'private', items_count: 1, created_at: '', updated_at: '' });
  const item = (id, playlist_id, name) => ({ id, playlist_id, name, added_by: null, youtube_url: '', youtube_video_id: '', thumbnail_url: '', duration: '', position: 0, created_at: '', updated_at: '' });
  Object.assign(state, { libraryFits: true, writes: 0, tables: {
    playlists: [playlist(playlistId, people.owner, 'Shared'), playlist(otherId, people.stranger, 'Private')],
    playlist_collaborators: ['editor', 'viewer'].map(role => ({ playlist_id: playlistId, user_id: people[role], role, created_at: '' })),
    playlist_items: [item(itemId, playlistId, 'Song'), item(otherItemId, otherId, 'Secret')],
  } });
  globalThis.__ratoPlaylists.library.clear();
  globalThis.__ratoPlaylists.items.clear();
};
test.beforeEach(reset);

for (const libraryFits of [true, false]) {
  test(`each person reads only their playlists, with their role (${libraryFits ? 'from memory' : 'from the database'})`, async () => {
    state.libraryFits = libraryFits;
    for (const person of ['owner', 'editor', 'viewer']) {
      const { data } = await call(person, 'list', 'GET');
      assert.deepEqual(data.playlists.map(({ access, id }) => ({ access, id })), [{ access: person, id: playlistId }]);
      const items = await call(person, 'items', 'GET');
      assert.equal(items.data.access, person);
      assert.deepEqual(items.data.items.map(({ id }) => id), [itemId]);
      assert.equal((await call(person, 'items', 'GET', { playlistId: otherId })).status, 404);
      assert.equal((await call(person, 'playlist', 'GET', { playlistId: otherId })).status, 404);
    }
    assert.deepEqual((await call('stranger', 'list', 'GET')).data.playlists.map(({ id }) => id), [otherId]);
    const denied = await call('stranger', 'items', 'GET');
    assert.equal(denied.status, 404);
    assert.equal(denied.data, undefined);
  });
}

const newItem = { body: { youtubeUrl: 'https://youtu.be/aaaaaaaaaaa' } };
const actions = [
  // [description, route, method, input, success status, people allowed]
  ['add a song', 'items', 'POST', newItem, 201, ['owner', 'editor']],
  ['remove a song', 'item', 'DELETE', { itemId }, 200, ['owner', 'editor']],
  ['edit the playlist', 'playlist', 'PATCH', { body: { name: 'Renamed' } }, 200, ['owner']],
  ['delete the playlist', 'playlist', 'DELETE', {}, 200, ['owner']],
  ['list collaborators', 'collaborators', 'GET', {}, 200, ['owner']],
  ['add a collaborator', 'collaborators', 'POST', { body: { role: 'editor', userId: uuid(5) } }, 201, ['owner']],
  ['change a collaborator', 'collaborator', 'PATCH', { body: { role: 'editor' }, userId: people.viewer }, 200, ['owner']],
  ['remove a collaborator', 'collaborator', 'DELETE', { userId: people.viewer }, 200, ['owner']],
];
for (const [description, route, method, input, success, allowed] of actions) {
  test(`only ${allowed.join(' and ')} can ${description}`, async () => {
    for (const person of Object.keys(people)) {
      reset();
      const { status } = await call(person, route, method, input);
      const expected = allowed.includes(person) ? success : person === 'stranger' ? 404 : 403;
      assert.equal(status, expected, person);
      if (expected !== success) assert.equal(state.writes, 0, `${person} wrote to the database`);
    }
  });
}

test('a song of another playlist cannot be removed through your own', async () => {
  assert.equal((await call('owner', 'item', 'DELETE', { itemId: otherItemId })).status, 404);
  assert.ok(state.tables.playlist_items.some(({ id }) => id === otherItemId));
});

test('a removed collaborator loses access at once, even to songs in memory', async () => {
  assert.equal((await call('viewer', 'items', 'GET')).status, 200);
  assert.equal((await call('owner', 'collaborator', 'DELETE', { userId: people.viewer })).status, 200);
  assert.equal((await call('viewer', 'items', 'GET')).status, 404);
  assert.deepEqual((await call('viewer', 'list', 'GET')).data.playlists, []);
});
