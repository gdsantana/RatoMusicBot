import { MessageFlags, type ChatInputCommandInteraction, type Client, type Interaction } from 'discord.js';

import { logOperational } from '../logs/operational-log';
import { handlePlayCommand, replyGuildOnly } from './commands/play';
import { handleLoopCommand, handlePauseCommand, handleResumeCommand, handleSkipCommand, handleStopCommand } from './commands/playback';
import { handleQueueCommand } from './commands/queue';
import { handleMixerCommand } from './commands/mixer';

type CachedChatInputCommandInteraction = ChatInputCommandInteraction<'cached'>;

async function replyCommandError(interaction: ChatInputCommandInteraction, message: string): Promise<void> {
  if (interaction.deferred || interaction.replied) {
    await interaction.editReply(message);
    return;
  }

  await interaction.reply({ content: message, flags: MessageFlags.Ephemeral });
}

async function handleChatInputCommand(client: Client, interaction: CachedChatInputCommandInteraction): Promise<void> {
  switch (interaction.commandName) {
    case 'play':
      await handlePlayCommand(client, interaction);
      return;
    case 'pause':
      await handlePauseCommand(interaction);
      return;
    case 'resume':
      await handleResumeCommand(interaction);
      return;
    case 'skip':
      await handleSkipCommand(interaction);
      return;
    case 'stop':
      await handleStopCommand(interaction);
      return;
    case 'loop':
      await handleLoopCommand(interaction);
      return;
    case 'queue':
      await handleQueueCommand(interaction);
      return;
    case 'mixer':
      await handleMixerCommand(client, interaction);
      return;
    default:
      return;
  }
}

async function handleInteractionCreate(client: Client, interaction: Interaction): Promise<void> {
  if (!interaction.isChatInputCommand()) return;

  if (!interaction.inCachedGuild()) {
    await replyGuildOnly(interaction);
    return;
  }

  try {
    await handleChatInputCommand(client, interaction);
  } catch (error) {
    logOperational({ guildId: interaction.guildId, level: 'error', stage: 'discord',
      code: 'DISCORD_COMMAND_FAILED', message: error instanceof Error ? error.message : 'Discord command failed' });
    await replyCommandError(interaction, '❌ Ocorreu um erro inesperado ao executar este comando.');
  }
}

export function registerDiscordEvents(client: Client): void {
  client.once('clientReady', () => {
    if (!client.user) return;

    console.log(`🚀 Bot online com sucesso como ${client.user.tag}!`);
    client.user.setActivity({
      name: 'músicas no canal de voz | /play',
      type: 2
    });
  });

  client.on('interactionCreate', (interaction) => {
    void handleInteractionCreate(client, interaction).catch(() => {
      logOperational({ level: 'warn', stage: 'discord', code: 'DISCORD_REPLY_FAILED',
        message: 'Could not send the Discord interaction reply' });
    });
  });

  client.on('error', (error) => {
    logOperational({ level: 'error', stage: 'discord', code: 'DISCORD_CLIENT_ERROR', message: error.message });
  });
}
