// Minimal Supabase stand-in (Auth + PostgREST) with a fixed round-trip latency.
import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import { createServer } from 'node:http';

export const guildId = '100000000000000001';
export const adminKey = 'bench-secret';
export const jwtSecret = 'bench-jwt-secret';
const now = '2026-01-01T00:00:00.000Z';
const keyId = 'bench-signing-key';
const signingKey = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pad = (value, length) => String(value).padStart(length, '0');

// Accounts that already exist. A cold session is a new login of one of them.
const users = Array.from({ length: 15 }, (_, index) => `11111111-1111-4111-8111-${pad(index, 12)}`);
const playlists = users.flatMap((ownerId, user) => Array.from({ length: 12 }, (_, index) => ({
  id: `22222222-2222-4222-8${pad(user, 3)}-${pad(index, 12)}`, owner_id: ownerId,
  name: `Playlist ${index + 1}`, description: null, visibility: 'private',
  items_count: 60, created_at: now, updated_at: now, playlist_collaborators: []
})));
const createItems = (playlistId) => Array.from({ length: 60 }, (_, index) => ({
  id: `33333333-3333-4333-8333-${pad(index, 12)}`, playlist_id: playlistId, added_by: null,
  youtube_url: `https://www.youtube.com/watch?v=bench${pad(index, 6)}`, youtube_video_id: `bench${pad(index, 6)}`,
  name: `Track ${index + 1}`, thumbnail_url: 'https://img.youtube.com/vi/x/hqdefault.jpg', duration: '3:00', position: index, created_at: now, updated_at: now
}));

// Custom soundpad sounds: 0.5 s of silence each, as s16le 48 kHz stereo WAV.
export const soundIds = Array.from({ length: 40 }, (_, index) => `44444444-4444-4444-8444-${pad(index, 12)}`);
const sounds = soundIds.map((id, index) => ({
  id, guild_id: guildId, name: `Sound ${pad(index, 2)}`, category: 'Bench', gain: 1, duration_ms: 500,
  size_bytes: 96_044, storage_path: `${guildId}/${id}.wav`, created_by: users[0], created_at: now, updated_at: now
}));
const wav = Buffer.alloc(96_044);
wav.write('RIFF', 0); wav.writeUInt32LE(96_036, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(48_000, 24); wav.writeUInt32LE(192_000, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(96_000, 40);

let algorithm = 'ES256';
let nextUser = 0;

function createSession(id, lifetimeSeconds, userId) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + lifetimeSeconds;
  const header = algorithm === 'ES256' ? { alg: 'ES256', kid: keyId, typ: 'JWT' } : { alg: 'HS256', typ: 'JWT' };
  const content = `${encode(header)}.${encode({ sub: userId, exp, session_id: id, role: 'authenticated', email: 'bench@example.test', user_metadata: { name: 'Bench' } })}`;
  const signature = algorithm === 'ES256' ? sign('sha256', Buffer.from(content), { dsaEncoding: 'ieee-p1363', key: signingKey.privateKey }) : createHmac('sha256', jwtSecret).update(content).digest();
  return {
    access_token: `${content}.${signature.toString('base64url')}`, refresh_token: `refresh.${userId}.${id}`,
    expires_at: exp, expires_in: lifetimeSeconds, token_type: 'bearer', user: { id: userId }
  };
}

const takeUser = () => users[nextUser++ % users.length];
export const getFirstPlaylistId = (userId) => playlists.find((playlist) => playlist.owner_id === userId).id;

/** A new session of the next account, with the id of its first playlist. */
export function createSessionCookie(id, lifetimeSeconds = 3600) {
  const userId = takeUser();
  const session = createSession(id, lifetimeSeconds, userId);
  return {
    name: 'sb-127-auth-token', value: `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`,
    playlistId: getFirstPlaylistId(userId)
  };
}

export function startFakeSupabase({ port, latencyMs, jwt = 'es256' }) {
  algorithm = jwt === 'es256' ? 'ES256' : 'HS256';
  const state = { latencyMs, requests: [], audits: [], allowed: true, closedSessions: new Set() };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let body = '';
    for await (const chunk of request) body += chunk;
    state.requests.push(`${request.method} ${url.pathname}`);
    const reply = (status, value, headers) => setTimeout(() => {
      response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      response.end(value === undefined ? undefined : JSON.stringify(value));
    }, state.latencyMs);

    if (url.pathname === '/auth/v1/.well-known/jwks.json') {
      const key = { ...signingKey.publicKey.export({ format: 'jwk' }), alg: 'ES256', kid: keyId, key_ops: ['verify'], use: 'sig' };
      return reply(200, { keys: algorithm === 'ES256' ? [key] : [] });
    }
    if (url.pathname === '/auth/v1/token') {
      const { auth_code: code, refresh_token: refreshToken } = JSON.parse(body);
      if (code) return reply(200, createSession(code, 3600, takeUser()));
      const [, userId, id] = refreshToken.split('.');
      return reply(200, createSession(`${id}-refreshed`, 3600, userId));
    }

    const authorization = request.headers.authorization?.replace('Bearer ', '');
    const isAdmin = authorization === adminKey;
    const claims = isAdmin || !authorization ? {} : JSON.parse(Buffer.from(authorization.split('.')[1], 'base64url').toString());
    const userId = claims.sub;

    if (url.pathname === '/auth/v1/logout') {
      state.closedSessions.add(claims.session_id);
      return reply(204);
    }
    if (url.pathname === '/auth/v1/user') {
      if (state.closedSessions.has(claims.session_id)) return reply(403, { code: 403, error_code: 'session_not_found', msg: 'Session not found' });
      return reply(200, { id: userId, aud: 'authenticated', email: claims.email, user_metadata: claims.user_metadata, app_metadata: {}, identities: [{ id: '300000000000000001', provider: 'discord' }], created_at: now });
    }

    if (url.pathname.startsWith('/storage/v1/object/soundpad/')) {
      return setTimeout(() => { response.writeHead(200, { 'Content-Type': 'audio/wav' }); response.end(wav); }, state.latencyMs);
    }

    // The admin key sees every row. A user only sees what row level security allows.
    const visible = (rows, owner) => isAdmin ? rows : rows.filter((row) => row[owner] === userId);
    const visiblePlaylists = () => visible(playlists, 'owner_id');
    const id = url.searchParams.get('id')?.replace('eq.', '');
    const playlistFilter = url.searchParams.get('playlist_id')?.replace('eq.', '');
    const nameFilter = url.searchParams.get('name')?.replace('ilike.', '').replaceAll('%', '').toLowerCase();
    const tables = {
      platform_allowed_users: () => visible(state.allowed ? users.map((user) => ({ user_id: user, can_view_logs: false })) : [], 'user_id'),
      guild_memberships: () => visible(users.map((user) => ({ user_id: user, guild_id: guildId, role: 'owner', can_read_queue: true, can_control_player: true })), 'user_id'),
      playlists: () => visiblePlaylists().filter((row) => !id || row.id === id),
      playlist_items: () => visiblePlaylists().filter((row) => !playlistFilter || row.id === playlistFilter)
        .flatMap((row) => createItems(row.id)).filter((item) => !nameFilter || item.name.toLowerCase().includes(nameFilter)),
      playlist_collaborators: () => [],
      soundpad_sounds: () => sounds.filter((row) => !id || row.id === id)
    };
    const table = url.pathname.replace('/rest/v1/', '');
    if (table === 'command_audit_logs') {
      state.audits.push(...[JSON.parse(body)].flat());
      return reply(201);
    }
    if (!tables[table]) return reply(404, { message: 'not found' });

    const rows = tables[table]();
    const offset = Number(url.searchParams.get('offset') ?? 0);
    const page = rows.slice(offset, offset + Number(url.searchParams.get('limit') ?? 1000));
    const total = request.headers.prefer?.includes('count=exact') ? rows.length : '*';
    return reply(200, request.headers.accept?.includes('vnd.pgrst.object') ? page[0] : page, { 'Content-Range': `0-${page.length - 1}/${total}` });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ state, close: () => server.close() })));
}
