// Minimal Supabase stand-in (Auth + PostgREST) with a fixed round-trip latency.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

export const guildId = '100000000000000001';
export const playlistId = '22222222-2222-4222-8222-222222222222';
const now = '2026-01-01T00:00:00.000Z';

const playlists = Array.from({ length: 12 }, (_, index) => ({
  id: index === 0 ? playlistId : `22222222-2222-4222-8222-${String(index).padStart(12, '0')}`,
  name: `Playlist ${index + 1}`, description: null, visibility: 'private',
  items_count: 25, created_at: now, updated_at: now, playlist_collaborators: []
}));
const items = Array.from({ length: 25 }, (_, index) => ({
  id: `33333333-3333-4333-8333-${String(index).padStart(12, '0')}`, playlist_id: playlistId, added_by: null,
  youtube_url: `https://www.youtube.com/watch?v=bench${String(index).padStart(6, '0')}`, youtube_video_id: `bench${String(index).padStart(6, '0')}`,
  name: `Track ${index + 1}`, thumbnail_url: 'https://img.youtube.com/vi/x/hqdefault.jpg', duration: '3:00', position: index, created_at: now, updated_at: now
}));

// Every session belongs to a different user, so a cold session never finds data cached for another one.
function createAccessToken(id, lifetimeSeconds, userId = randomUUID()) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + lifetimeSeconds;
  return { exp, userId, token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: userId, exp, session_id: id, role: 'authenticated' })}.${encode(id)}` };
}

function createSession(id, lifetimeSeconds, knownUserId) {
  const { exp, token, userId } = createAccessToken(id, lifetimeSeconds, knownUserId);
  return { access_token: token, refresh_token: `refresh.${userId}.${id}`, expires_at: exp, expires_in: lifetimeSeconds, token_type: 'bearer', user: { id: userId } };
}

export function createSessionCookie(id, lifetimeSeconds = 3600) {
  const session = createSession(id, lifetimeSeconds);
  return { name: 'sb-127-auth-token', value: `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}` };
}

export function startFakeSupabase({ port, latencyMs }) {
  const state = { latencyMs, requests: [], audits: [], allowed: true };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let body = '';
    for await (const chunk of request) body += chunk;
    state.requests.push(`${request.method} ${url.pathname}`);
    if (url.pathname === '/auth/v1/token') {
      const [, refreshUserId, id] = JSON.parse(body).refresh_token.split('.');
      return setTimeout(() => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(createSession(`${id}-refreshed`, 3600, refreshUserId)));
      }, state.latencyMs);
    }
    const token = request.headers.authorization?.split('.')[1];
    const userId = token && JSON.parse(Buffer.from(token, 'base64url').toString()).sub;
    const reply = (status, value) => setTimeout(() => {
      const single = request.headers.accept?.includes('vnd.pgrst.object');
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(value === undefined ? undefined : JSON.stringify(single && Array.isArray(value) ? value[0] : value));
    }, state.latencyMs);

    if (url.pathname === '/auth/v1/user') {
      return reply(200, { id: userId, aud: 'authenticated', email: 'bench@example.test', user_metadata: { name: 'Bench' }, app_metadata: {}, created_at: now });
    }
    const table = url.pathname.replace('/rest/v1/', '');
    if (table === 'platform_allowed_users') return reply(200, state.allowed ? [{ user_id: userId, can_view_logs: false }] : []);
    if (table === 'guild_memberships') return reply(200, [{ guild_id: guildId, role: 'owner', can_read_queue: true, can_control_player: true }]);
    if (table === 'command_audit_logs') {
      state.audits.push(...[JSON.parse(body)].flat());
      return reply(201);
    }
    const id = url.searchParams.get('id')?.replace('eq.', '');
    if (table === 'playlists') return reply(200, playlists.filter((row) => !id || row.id === id).map((row) => ({ ...row, owner_id: userId })));
    if (table === 'playlist_items') return reply(200, items);
    if (table === 'playlist_collaborators') return reply(200, []);
    return reply(404, { message: 'not found' });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ state, close: () => server.close() })));
}
