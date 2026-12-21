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
    .setDescription('Exibe a fila de reprodução atual.')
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
