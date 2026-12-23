import { REST, Routes, SlashCommandBuilder } from 'discord.js';
import '../config/load-env';

const commands = [
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('Toca o áudio de um vídeo do YouTube no seu canal de voz.')
    .addStringOption(option =>
      option.setName('link')
        .setDescription('O link do YouTube para tocar (URL)')
        .setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName('pause')
    .setDescription('Pausa a reprodução de áudio atual.'),
  new SlashCommandBuilder()
    .setName('resume')
    .setDescription('Retoma a reprodução de áudio pausada.'),
  new SlashCommandBuilder()
    .setName('skip')
    .setDescription('Pula para a próxima música na fila.'),
  new SlashCommandBuilder()
    .setName('stop')
    .setDescription('Para a reprodução, limpa a fila e desconecta o bot.'),
  new SlashCommandBuilder()
    .setName('loop')
    .setDescription('Altera as configurações de repetição (loop).')
    .addStringOption(option =>
      option.setName('modo')
        .setDescription('Escolha o modo de repetição')
        .setRequired(true)
        .addChoices(
          { name: 'Desativado (off)', value: 'off' },
          { name: 'Música Atual (song)', value: 'song' },
          { name: 'Fila Inteira (queue)', value: 'queue' }
        )
    ),
  new SlashCommandBuilder()
    .setName('queue')
    .setDescription('Exibe a fila de reprodução atual.'),
  new SlashCommandBuilder().setName('mixer').setDescription('Controla tracks simultâneas no mixer.')
    .addSubcommand(s => s.setName('start').setDescription('Inicia até quatro tracks no seu canal de voz.')
      .addStringOption(o => o.setName('track1').setDescription('Primeira música ou URL').setRequired(true))
      .addStringOption(o => o.setName('track2').setDescription('Segunda música ou URL'))
      .addStringOption(o => o.setName('track3').setDescription('Terceira música ou URL'))
      .addStringOption(o => o.setName('track4').setDescription('Quarta música ou URL'))
      .addIntegerOption(o => o.setName('volume1').setDescription('Volume da primeira (0 a 100)').setMinValue(0).setMaxValue(100))
      .addIntegerOption(o => o.setName('volume2').setDescription('Volume da segunda (0 a 100)').setMinValue(0).setMaxValue(100))
      .addIntegerOption(o => o.setName('volume3').setDescription('Volume da terceira (0 a 100)').setMinValue(0).setMaxValue(100))
      .addIntegerOption(o => o.setName('volume4').setDescription('Volume da quarta (0 a 100)').setMinValue(0).setMaxValue(100)))
    .addSubcommand(s => s.setName('add').setDescription('Adiciona uma track.').addStringOption(o => o.setName('query').setDescription('Música ou URL')).addIntegerOption(o => o.setName('position').setDescription('Posição na fila exibida').setMinValue(1)).addIntegerOption(o => o.setName('volume').setDescription('Volume (0 a 100)').setMinValue(0).setMaxValue(100)))
    .addSubcommand(s => s.setName('remove').setDescription('Remove uma track.').addStringOption(o => o.setName('track').setDescription('ID da track').setRequired(true)))
    .addSubcommand(s => s.setName('volume').setDescription('Ajusta o volume.').addStringOption(o => o.setName('track').setDescription('ID da track').setRequired(true)).addIntegerOption(o => o.setName('value').setDescription('Volume (0 a 100)').setMinValue(0).setMaxValue(100).setRequired(true)))
    .addSubcommand(s => s.setName('mute').setDescription('Silencia uma track.').addStringOption(o => o.setName('track').setDescription('ID da track').setRequired(true)).addBooleanOption(o => o.setName('muted').setDescription('Silenciada (padrão: sim)')))
    .addSubcommand(s => s.setName('pause').setDescription('Pausa o mixer ou uma track.').addStringOption(o => o.setName('track').setDescription('ID opcional da track')))
    .addSubcommand(s => s.setName('resume').setDescription('Retoma o mixer ou uma track.').addStringOption(o => o.setName('track').setDescription('ID opcional da track')))
    .addSubcommand(s => s.setName('stop').setDescription('Encerra o mixer.'))
    .addSubcommand(s => s.setName('list').setDescription('Lista as tracks e seus IDs.'))
].map(command => command.toJSON());

// Verifica se as variáveis de ambiente necessárias estão configuradas
const discordToken = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;

if (!discordToken || !clientId) {
  console.error('Erro: DISCORD_TOKEN e CLIENT_ID devem estar configurados no arquivo .env');
  process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(discordToken);

(async () => {
  try {
    console.log('Iniciando o registro dos comandos de barra (/)...');

    // Registra os comandos globalmente para todas as guildas
    await rest.put(
      Routes.applicationCommands(clientId),
      { body: commands },
    );

    console.log('Comandos de barra (/) registrados globalmente com sucesso!');
  } catch (error) {
    console.error('Erro ao registrar os comandos:', error instanceof Error ? error.message : 'Discord API');
    process.exitCode = 1;
  }
})();
