const test = require('node:test');
const assert = require('node:assert/strict');
const { REST, MessageFlags } = require('discord.js');
const { addSong, hears, joins, songs, startBot, until, untilHears, youtube } = require('./support.cjs');
const { registerDiscordEvents } = require('../src/discord/events.ts');

addSong('A', { frequency: 400 });
addSong('B', { frequency: 700 });
addSong('C', { frequency: 1100 });
addSong('short', { frequency: 1600, seconds: 0.4 });
addSong('blocked', { error: 'HTTP Error 403: Forbidden', fails: ['visionos'], frequency: 2000 });

/** `run('/play', { link: 'A' })` sends the command as someone in the voice channel, and returns the answer they see. */
async function startDiscord(t) {
  const bot = await startBot(t);
  const { client } = bot;
  registerDiscordEvents(client);
  client.voiceOf.set('ana', client.channels.get('20'));
  const messages = [];
  const run = async (command, options = {}, { inGuild = true, user = 'ana' } = {}) => {
    const [commandName, subcommand] = command.slice(1).split(' ');
    const answers = [];
    const read = name => options[name] ?? null;
    const answer = async content => { interaction.replied = true; answers.push(content.content ?? content); interaction.hidden = content.flags === MessageFlags.Ephemeral; };
    const interaction = {
      channel: { send: async text => { messages.push(text); } }, commandName, guild: client.guild, guildId: '10', user: { id: user, username: user },
      options: { getBoolean: read, getInteger: read, getString: read, getSubcommand: () => subcommand },
      inCachedGuild: () => inGuild, isChatInputCommand: () => true, deferReply: async () => { interaction.deferred = true; },
      // Like Discord, which takes one reply and then only edits of it.
      reply: async content => { assert.ok(!interaction.deferred && !interaction.replied, 'already replied'); await answer(content); },
      editReply: async content => { assert.ok(interaction.deferred || interaction.replied, 'nothing to edit'); await answer(content); },
    };
    client.emit('interactionCreate', interaction);
    await until(() => answers.length, `${command} was never answered`);
    return { hidden: Boolean(interaction.hidden), text: answers.join('\n') };
  };
  return { ...bot, get connection() { return bot.connection; }, messages, run };
}

test('/play joins the channel of who asked and announces the songs in the text channel', async t => {
  const discord = await startDiscord(t);
  assert.match((await discord.run('/play', { link: 'short' })).text, /short/);
  assert.equal(joins[0].channelId, '20');
  await untilHears(discord.connection, ['short']);
  await discord.run('/play', { link: 'blocked' });
  await discord.run('/play', { link: 'B' });
  await untilHears(discord.connection, ['B']);
  const seen = pattern => discord.messages.filter(text => pattern.test(text)).map(text => text.match(/\*\*(.*?)\*\*/)[1]);
  assert.deepEqual(seen(/Tocando agora/), ['short', 'B']);
  assert.deepEqual(seen(/Adicionada à fila/), ['blocked', 'B']);
  assert.deepEqual(seen(/Não foi possível reproduzir/), ['blocked']);
  assert.ok(discord.messages.every(text => !/403|https?:/.test(text)), 'technical details stay in the logs');
});

test('/play explains why it cannot play', async t => {
  const discord = await startDiscord(t);
  assert.match((await discord.run('/play', { link: 'A' }, { user: 'bia' })).text, /conectado a um canal de voz/);
  assert.match((await discord.run('/play', { link: 'no results' })).text, /Nenhuma música encontrada/);
  discord.client.granted.delete('Speak');
  assert.match((await discord.run('/play', { link: 'A' })).text, /Speak/);
  assert.equal(joins.length, 0);
});

test('/play with the link of a playlist warns that only one song was added', async t => {
  const discord = await startDiscord(t);
  const load = youtube.playlist_info;
  t.after(() => { youtube.playlist_info = load; });
  youtube.playlist_info = async () => ({ all_videos: async () => ['A', 'B'].map(title => ({ durationRaw: '1:00', title, url: songs[title].url })) });
  assert.match((await discord.run('/play', { link: 'https://www.youtube.com/playlist?list=PLaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' })).text, /\*\*A\*\*/);
  assert.equal(discord.messages.filter(text => text.startsWith('⚠️')).length, 1);
  assert.deepEqual((await discord.state()).next, []);
});

test('an error of the connection with Discord does not end the bot', async t => {
  const discord = await startDiscord(t);
  await discord.run('/play', { link: 'A' });
  discord.client.emit('error', new Error('socket closed'));
  await untilHears(discord.connection, ['A']);
});

test('the end of the queue is announced, unless it repeats', async t => {
  const discord = await startDiscord(t);
  await discord.run('/play', { link: 'short' });
  await until(() => discord.messages.some(text => /A fila acabou/.test(text)));
  discord.messages.length = 0;
  await discord.run('/play', { link: 'short' });
  await discord.run('/loop', { modo: 'queue' });
  const sent = discord.connection.packets.length;
  await until(() => discord.connection.packets.length > sent + 60, 'the song did not repeat');
  assert.ok(!discord.messages.some(text => /A fila acabou/.test(text)));
});

test('playback commands control the same queue as the dashboard', async t => {
  const discord = await startDiscord(t);
  for (const command of ['/pause', '/resume', '/skip', '/stop', '/loop', '/queue']) {
    assert.equal((await discord.run(command, { modo: 'song' })).hidden, true, `${command} without music is only shown to who asked`);
  }
  for (const link of ['A', 'B', 'C']) await discord.run('/play', { link });
  await untilHears(discord.connection, ['A']);
  const answer = await discord.run('/pause');
  assert.deepEqual([answer.hidden, (await discord.state()).status], [false, 'paused']);
  assert.equal((await discord.run('/pause')).hidden, true);
  await discord.run('/resume');
  assert.equal((await discord.state()).status, 'playing');
  await discord.run('/loop', { modo: 'queue' });
  const { text } = await discord.run('/queue');
  assert.match(text, /Tocando agora:\*\*\n.*\*\*A\*\*[^]*1\. .*\*\*B\*\*[^]*2\. .*\*\*C\*\*[^]*Fila Inteira/);
  await discord.run('/skip');
  await untilHears(discord.connection, ['B']);
  assert.deepEqual((await discord.state()).next, ['C', 'A']);
  await discord.run('/stop');
  assert.equal(discord.connection.state.status, 'destroyed');
});

test('a long queue is summarized', async t => {
  const discord = await startDiscord(t);
  for (let i = 0; i < 13; i++) await discord.play('A');
  const { text } = await discord.run('/queue');
  assert.match(text, /10\. /);
  assert.doesNotMatch(text, /11\. /);
  assert.match(text, /mais 2 música/);
});

test('/mixer plays songs together and controls each one', async t => {
  const discord = await startDiscord(t);
  assert.match((await discord.run('/mixer list')).text, /Não há mixer/);
  assert.match((await discord.run('/mixer start', { track1: 'A' }, { user: 'bia' })).text, /Conecte-se/);
  await discord.run('/mixer start', { track1: 'A', track2: 'B', volume2: 50 });
  await untilHears(discord.connection, ['A', 'B']);
  const list = async () => (await discord.run('/mixer list')).text;
  assert.match(await list(), /▶️ A — 100% .*\n▶️ B — 50%/);
  const [first, second] = (await discord.state()).mixer.tracks.map(({ id }) => id);

  await discord.run('/mixer mute', { track: first });
  await untilHears(discord.connection, ['B']);
  assert.match(await list(), /🔇 A/);
  await discord.run('/mixer mute', { muted: false, track: first });
  await discord.run('/mixer volume', { track: second, value: 0 });
  await untilHears(discord.connection, ['A']);
  await discord.run('/mixer volume', { track: second, value: 80 });
  await untilHears(discord.connection, ['A', 'B']);
  await discord.run('/mixer pause', { track: second });
  await untilHears(discord.connection, ['A']);
  assert.match(await list(), /⏸️ B — 80%/);
  await discord.run('/mixer resume', { track: second });
  await untilHears(discord.connection, ['A', 'B']);

  await discord.run('/play', { link: 'short' });
  await discord.run('/play', { link: 'C' });
  await discord.run('/mixer add', { position: 2 });
  await untilHears(discord.connection, ['A', 'B', 'C']);
  assert.deepEqual((await discord.state()).next, ['short']);
  await discord.run('/mixer remove', { track: first });
  await untilHears(discord.connection, ['B', 'C']);

  await discord.run('/mixer pause');
  assert.equal((await discord.state()).status, 'paused');
  await discord.run('/mixer resume');
  assert.equal((await discord.state()).status, 'playing');
  await discord.run('/mixer stop');
  assert.equal(discord.connection.state.status, 'destroyed');
});

test('commands outside a server are refused, and an unexpected failure still gets an answer', async t => {
  const discord = await startDiscord(t);
  const outside = await discord.run('/play', { link: 'A' }, { inGuild: false });
  assert.deepEqual([outside.hidden, joins.length], [true, 0]);
  assert.match(outside.text, /dentro de um servidor/);
  discord.client.guild.members.fetch = async () => { throw new Error('Discord is down: secret details'); };
  const failed = await discord.run('/play', { link: 'A' });
  assert.match(failed.text, /erro inesperado/);
  assert.doesNotMatch(failed.text, /secret/);
});

test('every command registered in Discord is answered', async t => {
  const published = [];
  t.mock.method(REST.prototype, 'put', async (path, { body }) => { published.push({ body, path }); });
  t.mock.method(console, 'log', () => {});
  Object.assign(process.env, { CLIENT_ID: '123', DISCORD_TOKEN: 'discord-token' });
  require('../src/discord/deploy-commands.ts');
  const [{ body, path }] = await until(() => published.length && published);
  assert.equal(path, '/applications/123/commands');
  const discord = await startDiscord(t);
  const commands = body.flatMap(({ name, options = [] }) => {
    const subcommands = options.filter(({ type }) => type === 1);
    return subcommands.length ? subcommands.map(option => `/${name} ${option.name}`) : [`/${name}`];
  });
  assert.equal(commands.length, 16);
  for (const command of commands) assert.ok((await discord.run(command)).text, command);
});
