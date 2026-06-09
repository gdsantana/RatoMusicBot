import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';

import { executeQueue } from '../../music/queue-service';

type CachedChatInputCommandInteraction = ChatInputCommandInteraction<'cached'>;

export async function handleQueueCommand(interaction: CachedChatInputCommandInteraction): Promise<void> {
  const result = executeQueue(interaction.guildId);

  if (!result.ok) {
    await interaction.reply({ content: result.message, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.reply({ content: result.message });
}
