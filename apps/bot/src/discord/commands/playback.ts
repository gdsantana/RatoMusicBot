import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';

import { executeLoop } from '../../music/loop-service';
import { getQueue } from '../../music/queue-manager';
import { executePause } from '../../music/pause-service';
import { getQueue, type LoopMode } from '../../music/queue-manager';
import { executeSkip } from '../../music/skip-service';
import { executeResume } from '../../music/resume-service';

type CachedChatInputCommandInteraction = ChatInputCommandInteraction<'cached'>;

export async function handlePauseCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const result = executePause({ guildId: interaction.guildId });

  if (result.ok) {
    await interaction.reply(result.message);
  } else {
    await interaction.reply({ content: result.message, flags: MessageFlags.Ephemeral });
  }
}

export async function handleResumeCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const result = executeResume({ guildId: interaction.guildId });

  if (result.ok) {
    await interaction.reply(result.message);
  } else {
    await interaction.reply({ content: result.message, flags: MessageFlags.Ephemeral });
  }
}

export async function handleSkipCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const result = executeSkip({ guildId: interaction.guildId });

  if (result.ok) {
    await interaction.reply(result.message);
  } else {
    await interaction.reply({ content: result.message, flags: MessageFlags.Ephemeral });
  }
}

export async function handleStopCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const queue = getQueue(interaction.guildId);

  if (!queue) {
    await interaction.reply({ content: '❌ Não há nenhuma fila ativa para parar.', flags: MessageFlags.Ephemeral });
    return;
  }

  queue.stop();
  await interaction.reply('⏹️ Fila limpa e bot desconectado!');
}

export async function handleLoopCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const result = executeLoop({
    guildId: interaction.guildId,
    mode: interaction.options.getString('modo')
  });

  if (!result.ok) {
    await interaction.reply({ content: result.message, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.reply(result.message);
}
