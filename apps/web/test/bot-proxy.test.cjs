const test = require('node:test');
const assert = require('node:assert/strict');
const { BOT_TOKEN, bot, call, db, membership, people, reset, settle, settleAfter, signIn, signedOut } = require('./support.cjs');

const base = '../src/app/api/bot';
const commands = require(`${base}/commands/[command]/route.ts`);
const join = require(`${base}/guilds/[guildId]/channels/[channelId]/join/route.ts`);
const channels = require(`${base}/guilds/[guildId]/channels/route.ts`);
const queue = require(`${base}/guilds/[guildId]/queue/route.ts`);
const events = require(`${base}/guilds/[guildId]/playback/events/route.ts`);
const health = require(`${base}/health/route.ts`);

// In guild 1: ana is a DJ, bia only listens, caio owns it and davi may not even see the queue.
test.beforeEach(async t => {
  t.mock.method(console, 'warn', () => {});
  await reset({ memberships: [
    membership('ana', '1', { can_control_player: true, role: 'dj' }), membership('bia', '1'),
    membership('caio', '1', { can_read_queue: false, role: 'owner' }), membership('davi', '1', { can_read_queue: false }),
  ] });
});
const command = (browser, name, body = { guildId: '1' }) => call(browser, commands.POST, { body, params: { command: name } });
const names = ['loop', 'pause', 'play', 'prefetch', 'queue-move', 'queue-play-now', 'queue-remove', 'resume', 'skip', 'stop', 'mixer-start', 'mixer-add', 'mixer-remove', 'mixer-volume', 'mixer-mute', 'mixer-pause', 'mixer-resume', 'mixer-stop'];

test('who controls the player sends every command to the bot, with the secret token of the server', async () => {
  const ana = signIn('ana');
  for (const name of names) {
    const body = { guildId: '1', extra: name };
    assert.equal((await command(ana, name, body)).status, 200, name);
    const request = bot.requests.at(-1);
    assert.deepEqual([request.path, request.method, request.body, request.headers.get('authorization')], [`/commands/${name}`, 'POST', body, `Bearer ${BOT_TOKEN}`]);
  }
  assert.equal((await command(signIn('caio'), 'skip')).status, 200, 'owners do not need the flags');
  assert.equal((await call(ana, join.POST, { body: {}, params: { channelId: '7', guildId: '1' } })).status, 200);
  assert.equal(bot.requests.at(-1).path, '/guilds/1/channels/7/join');
});

test('each person only reaches what they may do in that guild', async () => {
  const attempts = {
    'control the player': browser => command(browser, 'skip'),
    'move the bot': browser => call(browser, join.POST, { body: {}, params: { channelId: '7', guildId: '1' } }),
    'read the queue': browser => call(browser, queue.GET, { params: { guildId: '1' } }),
    'follow the playback': browser => call(browser, events.GET, { params: { guildId: '1' } }),
    'list the channels': browser => call(browser, channels.GET, { params: { guildId: '1' } }),
  };
  bot.answer = ({ path }) => path.endsWith('/events') ? new Response('', { headers: { 'content-type': 'text/event-stream' } }) : Response.json({ ok: true });
  const expected = {
    ana: [200, 200, 200, 200, 200], bia: [403, 403, 200, 200, 200], caio: [200, 200, 200, 200, 200], davi: [403, 403, 403, 403, 200],
    // Without platform access, and without a session.
    eva: [403, 403, 403, 403, 403], nobody: [401, 401, 401, 401, 401],
  };
  for (const [name, statuses] of Object.entries(expected)) {
    for (const [index, [description, attempt]] of Object.entries(attempts).entries()) {
      bot.requests.length = 0;
      const { response, status } = await attempt(people[name] ? signIn(name) : signedOut());
      await response?.body?.cancel();
      assert.equal(status, statuses[index], `${name}: ${description}`);
      assert.equal(bot.requests.length, status === 200 ? 1 : 0, `${name}: ${description}`);
    }
  }
  assert.equal((await command(signIn('ana'), 'skip', { guildId: '2' })).status, 403, 'another guild');
});

test('only known commands for a valid guild reach the bot', async () => {
  const ana = signIn('ana');
  for (const name of ['shutdown', '../guilds', '']) assert.equal((await command(ana, name)).code, 'COMMAND_NOT_FOUND', name);
  for (const body of [{}, null, { guildId: 1 }, { guildId: '1/../2' }, { guildId: '' }]) assert.equal((await command(ana, 'skip', body)).code, 'INVALID_GUILD_ID');
  assert.equal((await call(ana, events.GET, { params: { guildId: 'x' } })).status, 400);
  assert.equal(bot.requests.length, 0);
});

test('the channel of a join cannot lead the request to another guild or command', async () => {
  const ana = signIn('ana');
  // Next.js decodes the parameter, so "..%2F" in the address arrives here as "../".
  for (const channelId of ['../../2/channels/7', '../../../commands/stop?', '../../../commands/stop#', '..\\..\\..\\commands\\stop?', '%2e%2e/%2e%2e/2/channels/7', '..', '7/../8', '7\n', 'x', '']) {
    const { code, status } = await call(ana, join.POST, { body: { guildId: '2' }, params: { channelId, guildId: '1' } });
    assert.deepEqual([status, code], [400, 'INVALID_CHANNEL_ID'], JSON.stringify(channelId));
  }
  assert.equal(bot.requests.length, 0);
});

test('a permission granted just now works without logging in again', async () => {
  const bia = signIn('bia');
  assert.equal((await command(bia, 'skip')).status, 403);
  db.tables.guild_memberships.find(({ user_id }) => user_id === people.bia).can_control_player = true;
  assert.equal((await command(bia, 'skip')).status, 200);
});

test('commands are recorded with their author and result, a dragged slider only once', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ana = signIn('ana');
  await command(ana, 'skip');
  bot.answer = () => Response.json({ error: { code: 'QUEUE_NOT_FOUND' }, ok: false }, { status: 404 });
  const failed = await command(ana, 'pause');
  assert.deepEqual([failed.status, failed.code], [404, 'QUEUE_NOT_FOUND']);
  await command(ana, 'prefetch');
  await command(signIn('bia'), 'stop');
  const audits = () => db.tables.command_audit_logs.map(row => [row.command, row.status, row.user_id, row.guild_id]);
  assert.deepEqual(audits(), [['skip', 'success', people.ana, '1'], ['pause', 'failed', people.ana, '1']]);

  bot.answer = () => Response.json({ ok: true });
  const dragging = [1, 2, 3].map(volume => command(ana, 'mixer-volume', { guildId: '1', volume }));
  await settle();
  t.mock.timers.tick(1000);
  await Promise.all(dragging);
  await settleAfter();
  assert.equal(bot.requests.filter(({ path }) => path === '/commands/mixer-volume').length, 3);
  assert.equal(audits().filter(([name]) => name === 'mixer-volume').length, 1);
  await call(ana, join.POST, { body: {}, params: { channelId: '7', guildId: '1' } });
  bot.answer = () => Response.json({ ok: false }, { status: 403 });
  await call(ana, join.POST, { body: {}, params: { channelId: '7', guildId: '1' } });
  assert.deepEqual(audits().slice(-2).map(([name, status]) => [name, status]), [['join', 'success'], ['join', 'failed']]);
});

test('when the bot is down or answers garbage, the dashboard gets an error it can show', async () => {
  const ana = signIn('ana');
  bot.answer = () => { throw new TypeError('fetch failed'); };
  assert.deepEqual([(await command(ana, 'play')).code, (await call(ana, events.GET, { params: { guildId: '1' } })).code], ['BOT_API_UNAVAILABLE', 'BOT_API_UNAVAILABLE']);
  const down = await call(signedOut(), health.GET);
  assert.deepEqual([down.status, down.body.ok, down.body.bot.ready], [502, false, false]);
  bot.answer = () => new Response('<html>502</html>', { headers: { 'content-type': 'text/html' }, status: 502 });
  for (const name of ['play', 'skip']) assert.deepEqual([(await command(ana, name)).status, (await command(ana, name)).code], [502, 'BOT_API_INVALID_RESPONSE'], name);
  assert.equal((await call(ana, events.GET, { params: { guildId: '1' } })).code, 'BOT_API_SSE_UNAVAILABLE');
  bot.answer = () => Response.json({ bot: { ready: true, user: 'Rato' }, ok: true });
  assert.deepEqual((await call(signedOut(), health.GET)).body, { bot: { ready: true, user: 'Rato' }, ok: true });
});

/** Opens the event stream with a bot that keeps it open. */
async function follow(browser) {
  let end;
  let send;
  bot.answer = ({ signal }) => new Response(new ReadableStream({ start(controller) {
    end = () => controller.close();
    send = text => controller.enqueue(new TextEncoder().encode(text));
    signal.addEventListener('abort', () => controller.error(signal.reason));
  } }), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
  const controller = new AbortController();
  const { response } = await call(browser, events.GET, { params: { guildId: '1' }, signal: controller.signal });
  const received = { close: () => controller.abort(), done: false, end, send, text: '' };
  received.reading = (async () => { for await (const chunk of response.body) received.text += Buffer.from(chunk); received.done = true; })();
  await settle();
  return received;
}

test('the dashboard follows the playback until it closes', async () => {
  const stream = await follow(signIn('bia'));
  stream.send('event: snapshot\ndata: {"status":"playing"}\n\n');
  await settle();
  assert.match(stream.text, /^retry: 1000\n\nevent: snapshot\ndata: {"status":"playing"}\n\n$/);
  assert.equal(bot.requests[0].signal.aborted, false);
  stream.close();
  await settle();
  assert.equal(bot.requests[0].signal.aborted, true, 'the bot was left sending events');
  // When the bot restarts the stream ends, so the browser connects again.
  const restarted = await follow(signIn('bia'));
  restarted.end();
  await settle();
  assert.equal(restarted.done, true);
});

test('losing access, or the end of the session, closes an open stream', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: Date.now() });
  const revoked = await follow(signIn('bia'));
  t.mock.timers.tick(40_000);
  await settle();
  assert.equal(revoked.done, false);
  db.tables.guild_memberships = [];
  t.mock.timers.tick(40_000);
  await settle();
  assert.equal(revoked.done, true);
  assert.equal(bot.requests[0].signal.aborted, true);

  await reset({ memberships: [membership('bia', '1')] });
  const expiring = await follow(signIn('bia'));
  // One minute before the token expires, so the browser reconnects with a new one.
  for (let second = 0; second < 3500; second += 20) { t.mock.timers.tick(20_000); await settle(); }
  assert.equal(expiring.done, false);
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(expiring.done, true);
});
