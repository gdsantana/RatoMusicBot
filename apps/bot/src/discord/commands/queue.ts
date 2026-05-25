import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';

import { getQueue, type LoopMode } from '../../music/queue-manager';

type CachedChatInputCommandInteraction = ChatInputCommandInteraction<'cached'>;

export async function handleQueueCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const queue = getQueue(interaction.guildId);

  if (!queue || (!queue.currentSong && queue.songs.length === 0)) {
    await interaction.reply({ content: '❌ Não há músicas na fila no momento.', flags: MessageFlags.Ephemeral });
    return;
  }

  if (!queue.currentSong) {
    await interaction.reply({ content: '❌ Não há músicas na fila no momento.', flags: MessageFlags.Ephemeral });
    return;
  }

  let queueMsg = `**Tocando agora:**\n🎶 **${queue.currentSong.title}** [${queue.currentSong.duration}] (Solicitado por: *${queue.currentSong.requester}*)\n\n`;

  if (queue.songs.length > 0) {
    queueMsg += '**Próximas Músicas:**\n';
    queue.songs.slice(0, 10).forEach((song, index) => {
      queueMsg += `${index + 1}. **${song.title}** [${song.duration}] (Solicitado por: *${song.requester}*)\n`;
    });

    if (queue.songs.length > 10) {
      queueMsg += `\n...e mais ${queue.songs.length - 10} música(s) na fila.`;
    }
  }

  const nomesModos: Record<LoopMode, string> = {
    off: 'Desativado ❌',
    song: 'Música Atual 🔂',
    queue: 'Fila Inteira 🔁'
  };
  queueMsg += `\n\n🔄 **Modo de Repetição:** ${nomesModos[queue.loop]}`;

  await interaction.reply({ content: queueMsg });
}
