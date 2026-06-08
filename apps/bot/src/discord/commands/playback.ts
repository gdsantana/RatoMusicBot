import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';

import { getQueue, type LoopMode } from '../../music/queue-manager';
import { executeStop } from '../../music/stop-service';

type CachedChatInputCommandInteraction = ChatInputCommandInteraction<'cached'>;

export async function handlePauseCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const queue = getQueue(interaction.guildId);

  if (!queue) {
    await interaction.reply({ content: '❌ Não há nenhuma música tocando no momento.', flags: MessageFlags.Ephemeral });
    return;
  }

  const paused = queue.pause();

  if (paused) {
    await interaction.reply('⏸️ Reprodução pausada!');
  } else {
    await interaction.reply({ content: '⚠️ O reprodutor já está pausado ou não está ativo.', flags: MessageFlags.Ephemeral });
  }
}

export async function handleResumeCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const queue = getQueue(interaction.guildId);

  if (!queue) {
    await interaction.reply({ content: '❌ Não há nenhuma música ativa no momento.', flags: MessageFlags.Ephemeral });
    return;
  }

  const resumed = queue.resume();

  if (resumed) {
    await interaction.reply('▶️ Reprodução retomada!');
  } else {
    await interaction.reply({ content: '⚠️ O reprodutor já está tocando ou não está pausado.', flags: MessageFlags.Ephemeral });
  }
}

export async function handleSkipCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const queue = getQueue(interaction.guildId);

  if (!queue) {
    await interaction.reply({ content: '❌ Não há nenhuma música tocando na fila.', flags: MessageFlags.Ephemeral });
    return;
  }

  const skipped = queue.skip();

  if (skipped) {
    await interaction.reply('⏭️ Música pulada!');
  } else {
    await interaction.reply({ content: '⚠️ Não foi possível pular a música.', flags: MessageFlags.Ephemeral });
  }
}

export async function handleStopCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const result = executeStop({ guildId: interaction.guildId });

  if (!result.ok) {
    await interaction.reply({ content: result.message, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.reply(result.message);
}

export async function handleLoopCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const queue = getQueue(interaction.guildId);

  if (!queue) {
    await interaction.reply({ content: '❌ Não há nenhuma música tocando para configurar o loop.', flags: MessageFlags.Ephemeral });
    return;
  }

  const modo = interaction.options.getString('modo') as LoopMode | null;

  if (!modo) {
    await interaction.reply({ content: '❌ Informe um modo de repetição válido.', flags: MessageFlags.Ephemeral });
    return;
  }

  queue.loop = modo;

  const nomesModos: Record<LoopMode, string> = {
    off: 'Desativado ❌',
    song: 'Música Atual 🔂',
    queue: 'Fila Inteira 🔁'
  };

  await interaction.reply(`🔄 Repetição configurada para: **${nomesModos[modo]}**`);
}
