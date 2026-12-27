const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { db, es256, key, makeToken, membership, newKey, people, reset, settle } = require('./support.cjs');
const { forgetAccess, getAccess, trustAccessToken } = require('../src/lib/auth/access.ts');
const { refreshDirectory } = require('../src/lib/auth/directory.ts');

const hs256 = secret => ({ header: { alg: 'HS256', typ: 'JWT' }, sign: data => createHmac('sha256', secret).update(data).digest() });
/** Runs the check that Supabase does shortly after a token is accepted locally. */
const confirm = async t => { t.mock.timers.tick(250); await settle(); };
const signIn = (token, user = 'ana') => { db.sessions.set(token, people[user]); return token; };
const acceptedLocally = async token => {
  const before = db.sessionChecks;
  const access = await getAccess(token);
  return access.ok && db.sessionChecks === before;
};

test.beforeEach(async t => {
  t.mock.method(console, 'warn', () => {});
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  delete process.env.SUPABASE_JWT_SECRET;
  await reset({ allowed: ['ana', 'bia'], memberships: [membership('ana', '1'), membership('bia', '2', { role: 'owner' })] });
});

test('a signed session starts without waiting for Supabase, with only its own permissions', async t => {
  const token = signIn(makeToken());
  const access = await getAccess(token);
  assert.equal(access.ok, true);
  assert.equal(db.sessionChecks, 0);
  assert.equal(access.user.id, people.ana);
  assert.deepEqual([...access.memberships.keys()], ['1']);
  // The Discord ID is only known after Supabase confirms the session.
  assert.equal(access.user.discordUserId, undefined);
  await confirm(t);
  assert.equal(db.sessionChecks, 1);
  assert.equal((await getAccess(token)).user.discordUserId, '9001');
});

test('a forged token is never accepted', async () => {
  const valid = signIn(makeToken());
  const [header, , signature] = valid.split('.');
  const [, otherPayload] = makeToken({ sub: people.bia }).split('.');
  const forged = {
    'signed with another key': makeToken({}, es256({ ...newKey('current') })),
    'signed with an unknown key': makeToken({}, es256(newKey('unknown'))),
    'content of another user under a valid signature': `${header}.${otherPayload}.${signature}`,
    'without a signature': `${valid.slice(0, valid.lastIndexOf('.'))}.`,
    'with the "none" algorithm': makeToken({}, { header: { alg: 'none', typ: 'JWT' }, sign: () => Buffer.alloc(0) }),
    'with the "none" algorithm and a known key': makeToken({}, { header: { alg: 'none', kid: key.kid, typ: 'JWT' }, sign: () => Buffer.alloc(0) }),
    'signed with the public key as a secret': makeToken({}, { ...hs256(JSON.stringify(key.jwk)), header: { alg: 'HS256', kid: key.kid, typ: 'JWT' } }),
    'not a token': 'abc',
  };
  for (const [name, token] of Object.entries(forged)) {
    assert.deepEqual(await getAccess(token), { ok: false, reason: 'UNAUTHORIZED' }, name);
  }
});

test('an expired token or one with another role is never accepted locally, even when it came from Supabase', async () => {
  const past = Math.floor(Date.now() / 1000) - 1;
  for (const claims of [{ exp: past }, { role: 'anon' }, { role: 'service_role' }, { role: undefined }]) {
    const signed = makeToken(claims);
    assert.equal((await getAccess(signed)).ok, false, `signed ${JSON.stringify(claims)}`);
    const trusted = makeToken(claims);
    trustAccessToken(trusted);
    assert.equal((await getAccess(trusted)).ok, false, `trusted ${JSON.stringify(claims)}`);
  }
});

test('the legacy secret accepts only tokens signed with it', async () => {
  const signed = () => signIn(makeToken({}, hs256('legacy-secret')));
  assert.equal(await acceptedLocally(signed()), false, 'without the secret, Supabase decides');
  process.env.SUPABASE_JWT_SECRET = 'legacy-secret';
  assert.equal(await acceptedLocally(signed()), true);
  assert.equal((await getAccess(makeToken({}, hs256('wrong-secret')))).ok, false);
  assert.equal((await getAccess(makeToken({ exp: 1 }, hs256('legacy-secret')))).ok, false);
});

test('a token that logged out stops working at once, although its signature is still valid', async () => {
  const token = signIn(makeToken());
  assert.equal(await acceptedLocally(token), true);
  db.sessions.delete(token);
  forgetAccess(token);
  assert.deepEqual(await getAccess(token), { ok: false, reason: 'UNAUTHORIZED' });
});

test('a logout during the confirmation is not undone by its answer', async t => {
  const token = signIn(makeToken());
  let release;
  db.hold = new Promise(resolve => { release = resolve; });
  await getAccess(token);
  await confirm(t);
  assert.equal(db.sessionChecks, 1);
  forgetAccess(token);
  release();
  await settle();
  db.sessions.delete(token);
  assert.equal((await getAccess(token)).ok, false);
});

test('a session ended elsewhere is refused after its confirmation, and stays refused', async t => {
  const token = makeToken();
  assert.equal(await acceptedLocally(token), true);
  await confirm(t);
  assert.equal((await getAccess(token)).ok, false);
  assert.equal((await getAccess(token)).ok, false);
});

test('without platform access nothing is allowed, and a grant is effective immediately', async () => {
  const token = signIn(makeToken({ sub: people.caio }), 'caio');
  assert.deepEqual(await getAccess(token), { ok: false, reason: 'PLATFORM_ACCESS_REQUIRED' });
  db.tables.platform_allowed_users.push({ user_id: people.caio });
  const access = await getAccess(token);
  assert.equal(access.ok, true);
  assert.equal(access.memberships.size, 0);
});

test('revoked permissions stop working within 60 seconds', async t => {
  const token = signIn(makeToken());
  await getAccess(token);
  await confirm(t);
  db.tables.guild_memberships = [];
  assert.equal((await getAccess(token)).memberships.size, 1);
  t.mock.timers.tick(60_000);
  assert.equal((await getAccess(token)).memberships.size, 0);
});

test('the answer of Supabase must be about the user of the token', async () => {
  assert.deepEqual(await getAccess(signIn(makeToken({}, es256(newKey('unknown'))), 'bia')), { ok: false, reason: 'UNAUTHORIZED' });
});

test('an outage is an error, not a logout, and never grants access', async () => {
  const token = signIn(makeToken({}, es256(newKey('rotated'))));
  db.authDown = true;
  await assert.rejects(getAccess(token), /Failed to validate session/);
  db.authDown = false;
  assert.equal((await getAccess(token)).ok, true);
});

test('permissions in memory are not used when they are old or incomplete', async t => {
  assert.equal(await acceptedLocally(signIn(makeToken())), true);
  t.mock.timers.tick(60_000);
  assert.equal(await acceptedLocally(signIn(makeToken())), false, 'old');

  await refreshDirectory();
  assert.equal(await acceptedLocally(signIn(makeToken())), true);
  delete globalThis.__ratoDirectory;
  // Every user fits in one response, but not every membership.
  db.tables.guild_memberships.push(membership('ana', '3'));
  db.maxRows = 2;
  await refreshDirectory();
  assert.equal(await acceptedLocally(signIn(makeToken())), false, 'incomplete');
});
