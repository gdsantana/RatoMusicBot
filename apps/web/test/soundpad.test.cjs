const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

// In-memory stand-ins for the session, the database, the bucket and the bot.
const state = { audits: [], insertCommits: false, deleteError: null, insertError: null, removeError: null, tableMissing: false, membership: null, rows: [], files: new Map(), downloads: 0, listReads: 0, botCalls: [], botReply: null, botStatus: 200, user: 'user-1' };
const supabase = {
  auth: { getSession: async () => ({ data: { session: state.user ? { access_token: state.user, expires_at: 0 } : null }, error: null }) },
  from(table) {
    if (table === 'command_audit_logs') return { insert: async row => { state.audits.push(row); return { error: null }; } };
    throw new Error(`Unexpected table ${table}`);
  },
};
// Sounds are read and written with the admin client, like in production.
const adminTable = () => {
  const filters = [];
  let run = () => { state.listReads++; return state.tableMissing ? { data: null, error: { message: 'relation does not exist' } } : { data: matches(), error: null }; };
  const matches = () => state.rows.filter(row => filters.every(([key, value]) => row[key] === value));
  const conflict = (name, except) => state.rows.some(row => row !== except && row.guild_id === '1' && row.name.toLowerCase() === name?.toLowerCase());
  const settle = async () => run();
  const query = {
    select: () => query,
    eq: (key, value) => { filters.push([key, value]); return query; },
    order: () => query,
    insert: row => { run = () => {
      if (state.insertCommits) state.rows.push(row);
      if (state.insertError) return { data: null, error: state.insertError };
      if (conflict(row.name)) return { data: null, error: { code: '23505', message: 'duplicate' } };
      const saved = { gain: 1, ...row }; state.rows.push(saved); return { data: saved, error: null };
    }; return query; },
    update: changes => { run = () => {
      const [row] = matches();
      if (row && conflict(changes.name, row)) return { data: null, error: { code: '23505', message: 'duplicate' } };
      return { data: row ? Object.assign(row, changes) : null, error: null };
    }; return query; },
    delete: () => { run = () => { if (state.deleteError) return { data: null, error: state.deleteError }; const [row] = matches(); state.rows = state.rows.filter(item => item !== row); return { data: row ?? null, error: null }; }; return query; },
    single: settle,
    maybeSingle: settle,
    then: (resolve, reject) => settle().then(resolve, reject),
  };
  return query;
};
const admin = { from: adminTable, storage: { from: () => ({
  upload: async (path, file) => { state.files.set(path, Buffer.from(file)); return { error: null }; },
  remove: async paths => { if (state.removeError) return { error: state.removeError }; paths.forEach(path => state.files.delete(path)); return { error: null }; },
  download: async path => { state.downloads++; const file = state.files.get(path); return file ? { data: new Blob([file]), error: null } : { data: null, error: { message: 'missing' } }; },
}) } };
const stub = (path, exports) => {
  const filename = require.resolve(path);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
// Outside a server there is no response to wait for.
stub('next/server', { ...require('next/server'), after: task => void task() });
stub('../src/lib/auth/access.ts', { getAccess: async user => ({ ok: true, canViewLogs: false, memberships: new Map(state.membership ? [['1', state.membership], ['2', { ...state.membership, guild_id: '2' }]] : []), supabase, user: { id: user, user_metadata: {} } }) });
stub('../src/lib/supabase/server.ts', { createSupabaseServerClient: async () => supabase });
stub('../src/lib/supabase/admin.ts', { createSupabaseAdminClient: () => admin });
stub('../src/lib/bot-api.ts', { fetchBotApi: async (path, init) => { state.botCalls.push({ path, init }); if (state.botReply) return state.botReply(); return Response.json({ ok: state.botStatus === 200 }, { status: state.botStatus }); } });

const { encodeWav, parseWav } = require('../src/lib/soundpad/wav.ts');
const { DEFAULT_SOUNDS } = require('../src/lib/soundpad/default-sounds.ts');
const { forgetAudio } = require('../src/lib/soundpad/catalog.server.ts');
const { takeCooldown } = require('../src/lib/soundpad/cooldown.ts');
const base = '../src/app/api/bot/guilds/[guildId]/soundpad';
const catalogRoute = require(`${base}/route.ts`);
const playRoute = require(`${base}/play/route.ts`);
const volumeRoute = require(`${base}/volume/route.ts`);
const soundsRoute = require(`${base}/sounds/route.ts`);
const youtubeRoute = require(`${base}/sounds/youtube/route.ts`);
const { formatTime, parseTime, parseVideoLink } = require('../src/lib/soundpad/youtube-clip.ts');
const soundRoute = require(`${base}/sounds/[soundId]/route.ts`);

function makeWav(pcmBytes, { rate = 48000, channels = 2, bits = 16, format = 1 } = {}) {
  const wav = Buffer.alloc(44 + pcmBytes, 1);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + pcmBytes, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(format, 20); wav.writeUInt16LE(channels, 22); wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * channels * bits / 8, 28); wav.writeUInt16LE(channels * bits / 8, 32); wav.writeUInt16LE(bits, 34);
  wav.write('data', 36); wav.writeUInt32LE(pcmBytes, 40);
  return wav;
}
const dj = { guild_id: '1', role: 'dj', can_read_queue: true, can_control_player: true };
const viewer = { ...dj, role: 'viewer', can_control_player: false };
const context = (guildId = '1') => ({ params: Promise.resolve({ guildId }) });
const post = (route, body, guildId) => route.POST(new Request('http://test', { method: 'POST', body: JSON.stringify(body) }), context(guildId));
const customId = '11111111-1111-4111-8111-111111111111';
/** Drops the lists in memory, as if the test had changed the rows before the server started. */
const editDatabase = () => globalThis.__ratoSoundpad.rows.clear();
let user = 0;
test.beforeEach(() => {
  Object.assign(state, { audits: [], insertCommits: false, deleteError: null, insertError: null, removeError: null, tableMissing: false, membership: dj, rows: [], files: new Map(), downloads: 0, listReads: 0, botCalls: [], botReply: null, botStatus: 200, user: `user-${++user}` });
  editDatabase();
});

test('parseWav returns only the samples and rejects anything but bounded s16le 48 kHz stereo', () => {
  const parsed = parseWav(makeWav(192000));
  assert.equal(parsed.pcm.byteLength, 192000);
  assert.equal(parsed.durationMs, 1000);
  assert.equal(parseWav(makeWav(1920000)).durationMs, 10000);

  const code = expected => error => error.code === expected;
  assert.throws(() => parseWav(makeWav(1920004)), code('SOUND_TOO_LONG'));
  for (const options of [{ rate: 44100 }, { channels: 1 }, { bits: 8 }, { format: 3 }]) {
    assert.throws(() => parseWav(makeWav(400, options)), code('UNSUPPORTED_WAV'));
  }
  assert.throws(() => parseWav(makeWav(0)), code('INVALID_WAV'));
  assert.throws(() => parseWav(makeWav(6)), code('INVALID_WAV'));
  assert.throws(() => parseWav(makeWav(400).subarray(0, 200)), code('INVALID_WAV'));
  assert.throws(() => parseWav(Buffer.from('not audio at all')), code('INVALID_WAV'));
  assert.throws(() => parseWav(Buffer.alloc(0)), code('INVALID_WAV'));

  // Other chunks may come before the samples.
  const wav = makeWav(400);
  const list = Buffer.from([...Buffer.from('LIST'), 3, 0, 0, 0, 1, 2, 3, 0]);
  assert.equal(parseWav(Buffer.concat([wav.subarray(0, 36), list, wav.subarray(36)])).pcm.byteLength, 400);
  const pcm = Uint8Array.from({ length: 400 }, (_, i) => i % 256);
  assert.deepEqual(Buffer.from(parseWav(encodeWav(pcm)).pcm), Buffer.from(pcm));
});

test('every default sound has a valid file and the declared duration', () => {
  for (const sound of DEFAULT_SOUNDS) {
    assert.equal(parseWav(readFileSync(`${__dirname}/../assets/soundpad/${sound.id}.wav`)).durationMs, sound.durationMs, sound.id);
  }
});

test('cooldown is per user', () => {
  assert.equal(takeCooldown('a', 1000), true);
  assert.equal(takeCooldown('a', 1499), false);
  assert.equal(takeCooldown('b', 1499), true);
  assert.equal(takeCooldown('a', 1500), true);
});

test('catalog lists default sounds plus the custom sounds of that guild only', async () => {
  const row = { name: 'Oi', category: 'memes', gain: 1, duration_ms: 500 };
  state.rows = [{ ...row, id: customId, guild_id: '1' }, { ...row, id: 'other', guild_id: '2' }];
  const { data } = await (await catalogRoute.GET(new Request('http://test'), context())).json();
  assert.deepEqual(data.sounds.filter(sound => sound.source === 'custom').map(sound => sound.id), [customId]);
  assert.equal(data.sounds.length, DEFAULT_SOUNDS.length + 1);
  assert.equal(JSON.stringify(data).includes('storage_path'), false);
  assert.equal(data.customUnavailable, false);
  assert.deepEqual(data.permissions, { canPlay: true });

  editDatabase();
  state.tableMissing = true;
  const degraded = await (await catalogRoute.GET(new Request('http://test'), context())).json();
  assert.equal(degraded.data.customUnavailable, true);
  assert.equal(degraded.data.sounds.length, DEFAULT_SOUNDS.length);
});

test('play sends a default sound to the bot as PCM and enforces the cooldown', async () => {
  const response = await post(playRoute, { soundId: 'laser' });
  assert.equal(response.status, 200);
  const [call] = state.botCalls;
  assert.equal(call.path, '/guilds/1/soundpad/play?soundId=laser&gain=0.7');
  assert.equal(call.init.headers['Content-Type'], 'application/octet-stream');
  assert.equal(call.init.body.byteLength, 96000);
  assert.deepEqual(state.audits.map(({ command, status }) => [command, status]), [['soundpad-play', 'success']]);

  assert.equal((await post(playRoute, { soundId: 'laser' })).status, 429);
  assert.equal(state.botCalls.length, 1);
});

test('play tells the bot which channel to join and refuses anything that is not a channel id', async () => {
  for (const voiceChannelId of ['', 'x', '1&gain=1', 5, null]) assert.equal((await post(playRoute, { soundId: 'laser', voiceChannelId })).status, 400);
  assert.equal(state.botCalls.length, 0);
  assert.equal((await post(playRoute, { soundId: 'laser', voiceChannelId: '123' })).status, 200);
  assert.equal(state.botCalls[0].path, '/guilds/1/soundpad/play?soundId=laser&gain=0.7&voiceChannelId=123');
});

test('custom sounds are downloaded once, stay inside their guild and stop when removed', async () => {
  state.rows = [{ id: customId, guild_id: '1', name: 'Oi', category: 'memes', gain: 0.5, duration_ms: 500, storage_path: `1/${customId}.wav` }];
  state.files.set(`1/${customId}.wav`, makeWav(96000));
  forgetAudio(customId);
  const play = guildId => { state.user = `user-${++user}`; return post(playRoute, { soundId: customId }, guildId); };

  assert.equal((await play()).status, 200);
  assert.equal((await play()).status, 200);
  assert.equal(state.downloads, 1);
  assert.equal(state.botCalls[1].init.body.byteLength, 96000);
  assert.equal((await play('2')).status, 404);
  state.membership = { ...dj, role: 'admin' };
  assert.equal((await change('DELETE', customId)).status, 200);
  assert.equal((await play()).status, 404);
  assert.equal(state.botCalls.length, 2);
});

const settled = () => new Promise(resolve => setTimeout(resolve, 20));

test('an uploaded sound is listed and plays at once, and the list is read again only after a change', async () => {
  const names = async () => (await (await catalogRoute.GET(new Request('http://test'), context())).json()).data.sounds.filter(sound => sound.source === 'custom').map(sound => sound.name);
  assert.deepEqual(await names(), []);
  assert.deepEqual(await names(), []);
  assert.equal(state.listReads, 1);

  const { id } = (await (await upload(makeWav(96000))).json()).data.sound;
  assert.deepEqual(await names(), ['Oi']);
  const reads = state.listReads;
  assert.equal((await post(playRoute, { soundId: id })).status, 200);
  await settled();
  assert.deepEqual([state.botCalls[0].init.body.byteLength, state.downloads, state.listReads], [96000, 0, reads]);
  await change('PATCH', id, { name: 'Novo' });
  assert.deepEqual(await names(), ['Novo']);
  await change('DELETE', id);
  assert.deepEqual(await names(), []);
});

test('opening the soundpad downloads its sounds, only for those who may play them', async () => {
  const ids = [2, 3].map(number => customId.replace(/.$/, number));
  state.rows = ids.map(id => ({ id, guild_id: '1', name: id, category: 'memes', gain: 1, duration_ms: 500, storage_path: `1/${id}.wav` }));
  ids.forEach(id => state.files.set(`1/${id}.wav`, makeWav(96000)));

  state.membership = viewer;
  await catalogRoute.GET(new Request('http://test'), context());
  await settled();
  assert.equal(state.downloads, 0);

  state.membership = dj;
  await Promise.all([catalogRoute.GET(new Request('http://test'), context()), catalogRoute.GET(new Request('http://test'), context())]);
  await settled();
  assert.equal(state.downloads, 2);
  assert.equal((await post(playRoute, { soundId: ids[0] })).status, 200);
  assert.equal(state.downloads, 2);
});

test('a sound added elsewhere is found although the list in memory does not have it', async () => {
  await catalogRoute.GET(new Request('http://test'), context());
  state.rows = [{ id: customId, guild_id: '1', name: 'Oi', category: 'memes', gain: 1, duration_ms: 500, storage_path: `1/${customId}.wav` }];
  state.files.set(`1/${customId}.wav`, makeWav(96000));
  assert.equal((await post(playRoute, { soundId: customId })).status, 200);
});

test('soundpad routes enforce permissions and forward bot refusals', async t => {
  state.membership = viewer;
  assert.equal((await post(playRoute, { soundId: 'laser' })).status, 403);
  assert.equal((await post(volumeRoute, { volume: 10 })).status, 403);
  assert.equal((await catalogRoute.GET(new Request('http://test'), context())).status, 200);
  state.membership = null;
  assert.equal((await catalogRoute.GET(new Request('http://test'), context())).status, 403);
  state.user = null;
  assert.equal((await post(playRoute, { soundId: 'laser' })).status, 401);
  assert.equal(state.botCalls.length, 0);

  state.user = 'refused';
  state.membership = dj;
  state.botStatus = 409;
  assert.equal((await post(playRoute, { soundId: 'laser' })).status, 409);
  for (const volume of [-1, 101, '10', null]) assert.equal((await post(volumeRoute, { volume })).status, 400);
  assert.equal((await post(volumeRoute, { volume: 10 }, 'abc')).status, 400);
  state.botStatus = 200;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const volume of [0, 100]) assert.equal((await post(volumeRoute, { volume })).status, 200);
  assert.deepEqual([state.botCalls.at(-1).path, JSON.parse(state.botCalls.at(-1).init.body)], ['/guilds/1/soundpad/volume', { volume: 100 }]);
  // Dragging the slider is recorded once.
  t.mock.timers.tick(1000);
  await new Promise(setImmediate);
  assert.deepEqual(state.audits.map(({ command, status }) => [command, status]).slice(-1), [['soundpad-volume', 'success']]);
  assert.equal(state.audits.filter(({ command, status }) => command === 'soundpad-volume' && status === 'success').length, 1);
});

const owner = { ...viewer, role: 'owner' };
const upload = (body, { name = 'Oi', category = 'Memes', guildId } = {}) =>
  soundsRoute.POST(new Request(`http://test?${new URLSearchParams({ name, category })}`, { method: 'POST', body, headers: { 'Content-Type': 'audio/wav' }, duplex: 'half' }), context(guildId));
const change = (method, soundId, body, guildId = '1') =>
  soundRoute[method](new Request('http://test', { method, body: body && JSON.stringify(body) }), { params: Promise.resolve({ guildId, soundId }) });
const errorCode = async response => (await response.json()).error.code;

test('every member adds sounds and changes only their own, while admins change any', async () => {
  const editable = async () => (await (await catalogRoute.GET(new Request('http://test'), context())).json()).data.sounds.filter(sound => sound.editable).map(sound => sound.name);
  const otherId = '7f3c0b1e-0000-4000-8000-000000000002';
  state.membership = viewer;
  const added = await upload(makeWav(400));
  assert.equal(added.status, 201);
  const { id } = (await added.json()).data.sound;
  state.rows.push({ id: otherId, guild_id: '1', name: 'De outra pessoa', created_by: 'someone', storage_path: 'x' }, { id: 'c', guild_id: '1', name: 'Sem autor', created_by: null });
  editDatabase();

  assert.deepEqual(await editable(), ['Oi']);
  assert.equal((await change('PATCH', id, { name: 'Meu' })).status, 200);
  for (const role of ['viewer', 'dj']) {
    state.membership = { ...dj, role };
    assert.equal((await change('PATCH', otherId, { name: 'x' })).status, 404);
    assert.equal((await change('DELETE', otherId)).status, 404);
  }
  assert.equal(state.rows[1].name, 'De outra pessoa');
  assert.equal((await change('DELETE', id)).status, 200);

  state.membership = { ...viewer, role: 'admin' };
  assert.deepEqual(await editable(), ['De outra pessoa', 'Sem autor']);
  assert.equal((await change('PATCH', otherId, { name: 'x' })).status, 200);
  assert.equal((await change('DELETE', otherId)).status, 200);

  // Outside the guild, or without access to its queue, nobody adds anything.
  for (const membership of [null, { ...viewer, can_read_queue: false }]) {
    state.membership = membership;
    assert.equal((await upload(makeWav(400))).status, 403);
    assert.equal((await importClip()).status, 403);
    assert.equal((await change('DELETE', otherId)).status, 403);
  }
});

test('upload stores a clean WAV and its row under the guild', async () => {
  state.membership = owner;
  const wav = makeWav(192000);
  const secret = Buffer.from([...Buffer.from('LIST'), 4, 0, 0, 0, ...Buffer.from('GPS!')]);
  const response = await upload(Buffer.concat([wav, secret]), { name: '  Oi  ' });
  assert.equal(response.status, 201);
  const { sound } = (await response.json()).data;
  assert.deepEqual({ ...sound, id: '' }, { id: '', name: 'Oi', category: 'Memes', durationMs: 1000, editable: true, gain: 1, source: 'custom' });
  const [row] = state.rows;
  assert.equal(row.storage_path, `1/${sound.id}.wav`);
  assert.equal(row.created_by, state.user);
  assert.equal(row.size_bytes, 192044);
  assert.deepEqual(state.audits.map(({ command, status }) => [command, status]), [['soundpad-upload', 'success']]);
  assert.equal(state.files.get(row.storage_path).includes('GPS!'), false);
});

test('upload refuses invalid input without storing anything', async () => {
  state.membership = owner;
  assert.equal(await errorCode(await upload(makeWav(1920004))), 'SOUND_TOO_LONG');
  assert.equal(await errorCode(await upload(makeWav(400, { rate: 44100 }))), 'UNSUPPORTED_WAV');
  assert.equal(await errorCode(await upload(Buffer.from('<html>'))), 'INVALID_WAV');
  assert.equal(await errorCode(await upload(undefined)), 'INVALID_WAV');
  for (const fields of [{ name: ' ' }, { name: 'x'.repeat(41) }, { name: 'a\nb' }, { category: '' }, { category: 'x'.repeat(31) }]) {
    assert.equal(await errorCode(await upload(makeWav(400), fields)), 'INVALID_SOUND');
  }
  // Streamed without Content-Length, so only counting the bytes can stop it.
  let sent = 0;
  const endless = new ReadableStream({ pull(controller) { sent++; controller.enqueue(new Uint8Array(1024 * 1024)); } });
  assert.equal((await upload(endless)).status, 413);
  assert.ok(sent < 6);
  assert.equal((await upload(makeWav(400), { guildId: 'abc' })).status, 400);
  assert.equal(state.files.size, 0);
  assert.equal(state.rows.length, 0);
});

test('upload enforces the guild limit and removes the file when the row cannot be saved', async () => {
  state.membership = owner;
  assert.equal((await upload(makeWav(400))).status, 201);
  assert.equal(await errorCode(await upload(makeWav(400), { name: 'OI' })), 'SOUND_NAME_TAKEN');
  assert.equal(state.files.size, 1);
  state.insertError = { code: 'XX000', message: 'down' };
  assert.equal(await errorCode(await upload(makeWav(400), { name: 'Outro' })), 'SOUND_SAVE_FAILED');
  assert.equal(state.files.size, 1);

  // The row was committed but its response was lost: neither half may be left behind.
  state.insertCommits = true;
  assert.equal(await errorCode(await upload(makeWav(400), { name: 'Outro' })), 'SOUND_SAVE_FAILED');
  assert.equal(state.rows.length, 1);
  assert.equal(state.files.size, 1);
  // If it cannot be undone, the row keeps its file and still plays.
  state.deleteError = { message: 'down' };
  await upload(makeWav(400), { name: 'Outro' });
  assert.equal(state.rows.length, 2);
  assert.ok(state.files.has(state.rows[1].storage_path));
  state.files.delete(state.rows[1].storage_path);

  Object.assign(state, { insertCommits: false, deleteError: null });
  state.insertError = null;
  state.rows = Array.from({ length: 50 }, (_, i) => ({ guild_id: '1', name: `s${i}` }));
  assert.equal(await errorCode(await upload(makeWav(400), { name: 'Mais um' })), 'SOUND_LIMIT');
  assert.equal(state.files.size, 1);
});

test('editing and removing stay inside the guild and validate every field', async () => {
  state.membership = owner;
  const path = `1/${customId}.wav`;
  state.rows = [{ id: customId, guild_id: '1', name: 'Oi', category: 'Memes', gain: 1, duration_ms: 500, storage_path: path }, { id: 'b', guild_id: '1', name: 'Outro' }];
  state.files.set(path, makeWav(400));

  assert.equal((await change('PATCH', customId, { name: 'Olá', gain: 0.4 })).status, 200);
  assert.equal(state.rows[0].name, 'Olá');
  assert.equal(state.rows[0].gain, 0.4);
  assert.equal(state.rows[0].category, 'Memes');
  assert.equal(await errorCode(await change('PATCH', customId, { name: 'OUTRO' })), 'SOUND_NAME_TAKEN');
  for (const body of [{}, { name: '' }, { gain: 2 }, { gain: '1' }, { storage_path: 'x' }]) assert.equal((await change('PATCH', customId, body)).status, 400);
  assert.equal((await change('PATCH', customId, { name: 'x' }, '2')).status, 404);
  assert.equal((await change('DELETE', customId, undefined, '2')).status, 404);
  assert.equal((await change('DELETE', 'laser')).status, 404);
  assert.equal(state.files.size, 1);

  assert.equal((await change('DELETE', customId)).status, 200);
  assert.equal(state.files.size, 0);
  assert.equal((await change('DELETE', customId)).status, 404);

  // The sound is gone for users even when its file could not be deleted.
  state.rows = [{ id: customId, guild_id: '1', name: 'Oi', storage_path: path }];
  state.removeError = { message: 'down' };
  assert.equal((await change('DELETE', customId)).status, 200);
  assert.equal(state.rows.length, 0);
});

const videoId = 'dQw4w9WgXcQ';
const importClip = (fields = {}, guildId) =>
  youtubeRoute.POST(new Request('http://test', { method: 'POST', body: JSON.stringify({ name: 'Oi', category: 'Memes', videoId, startMs: 83000, durationMs: 1000, ...fields }) }), context(guildId));

test('a YouTube excerpt is saved like an uploaded sound', async () => {
  state.membership = owner;
  state.botReply = () => new Response(Buffer.alloc(192000, 1), { headers: { 'Content-Type': 'application/octet-stream' } });
  const response = await importClip();
  assert.equal(response.status, 201);
  const { sound } = (await response.json()).data;
  assert.deepEqual({ ...sound, id: '' }, { id: '', name: 'Oi', category: 'Memes', durationMs: 1000, editable: true, gain: 1, source: 'custom' });
  assert.equal(parseWav(state.files.get(`1/${sound.id}.wav`)).durationMs, 1000);
  assert.equal(state.botCalls[0].path, '/soundpad/youtube-clip');
  assert.deepEqual(JSON.parse(state.botCalls[0].init.body), { videoId, startMs: 83000, durationMs: 1000 });
});

test('a YouTube import is refused before the download whenever possible', async () => {
  state.membership = viewer;
  for (const fields of [{ name: '' }, { category: 1 }]) assert.equal(await errorCode(await importClip(fields)), 'INVALID_SOUND');
  for (const value of ['x', `${videoId}&`, null, 5]) assert.equal(await errorCode(await importClip({ videoId: value })), 'INVALID_YOUTUBE_LINK');
  for (const fields of [{ startMs: -1 }, { startMs: 600001 }, { startMs: '0' }, { durationMs: 10001 }, { durationMs: 0 }, { durationMs: 1000.5 }]) assert.equal(await errorCode(await importClip(fields)), 'INVALID_CLIP');
  state.rows = [{ guild_id: '1', name: 'OI' }];
  assert.equal(await errorCode(await importClip()), 'SOUND_NAME_TAKEN');
  state.rows = Array.from({ length: 50 }, (_, i) => ({ guild_id: '1', name: `s${i}` }));
  assert.equal(await errorCode(await importClip()), 'SOUND_LIMIT');
  assert.equal(state.botCalls.length, 0);

  state.rows = [];
  state.botReply = () => Response.json({ ok: false, error: { code: 'YOUTUBE_FAILED' } }, { status: 502 });
  const failed = await importClip();
  assert.equal(failed.status, 502);
  assert.equal(await errorCode(failed), 'YOUTUBE_FAILED');
  state.botReply = () => { throw new Error('down'); };
  assert.equal(await errorCode(await importClip()), 'BOT_API_UNAVAILABLE');
  assert.equal(state.files.size, 0);
  assert.equal(state.rows.length, 0);
});

test('video links and times are read the way people write them', () => {
  const links = {
    [`https://www.youtube.com/watch?v=${videoId}&list=PL1&t=83s`]: 83000,
    [`youtu.be/${videoId}?si=abc&t=1m23s`]: 83000,
    [`  https://music.youtube.com/watch?v=${videoId} `]: null,
    [`https://youtube.com/shorts/${videoId}`]: null,
    [`https://www.youtube.com/embed/${videoId}?start=5`]: 5000,
    [`https://youtu.be/${videoId}?t=abc`]: null,
  };
  for (const [link, startMs] of Object.entries(links)) assert.deepEqual(parseVideoLink(link), { videoId, startMs }, link);
  for (const link of ['', 'uma música', 'https://www.youtube.com/', 'https://youtu.be/curto', `https://example.com/watch?v=${videoId}`, 'https://www.youtube.com/playlist?list=PL1']) assert.equal(parseVideoLink(link), null, link);

  for (const [text, ms] of [['83', 83000], ['1:23', 83000], ['0:00', 0], ['1:23,5', 83500], ['1:02:03.25', 3723250], ['', null], ['1:', null], ['-5', null], ['abc', null]]) assert.equal(parseTime(text), ms, text);
  assert.equal(formatTime(83000), '1:23');
  assert.equal(formatTime(5000), '0:05');
});
