import { type ChatInputCommandInteraction, type Client } from 'discord.js';
import { executeMixer, type MixerCommand } from '../../music/mixer-service';
import { getGuildPlaybackSnapshot } from '../../music/playback-sync';

type Interaction = ChatInputCommandInteraction<'cached'>;
const actionByName: Record<string, MixerCommand> = { start: 'mixer-start', add: 'mixer-add', remove: 'mixer-remove', volume: 'mixer-volume', mute: 'mixer-mute', pause: 'mixer-pause', resume: 'mixer-resume', stop: 'mixer-stop' };
export async function handleMixerCommand(client: Client, interaction: Interaction): Promise<void> {
  const action = interaction.options.getSubcommand();
  await interaction.deferReply();
  if (action === 'list') {
    const mixer = getGuildPlaybackSnapshot(interaction.guildId).mixer;
    await interaction.editReply(mixer?.tracks.length ? mixer.tracks.map(track => `${track.muted ? '🔇' : track.status === 'paused' ? '⏸️' : track.status === 'playing' ? '▶️' : track.status === 'ended' ? '✅' : '❌'} ${track.song.title.replace(/@/g, '@\u200b')} — ${track.volume}% (\`${track.id}\`)`).join('\n') : 'Não há mixer ativo.');
    return;
  }
  const voice = action === 'start' ? await interaction.guild.members.fetch(interaction.user.id).then(member => member.voice.channel) : null;
  const snapshot = getGuildPlaybackSnapshot(interaction.guildId);
  const input = {
    guildId: interaction.guildId,
    requester: interaction.user.username,
    sessionId: action === 'start' ? undefined : snapshot.mixer?.id,
    voiceChannelId: voice?.id,
    tracks: action === 'start' ? [1, 2, 3, 4].flatMap(index => {
      const query = interaction.options.getString(`track${index}`);
      return query ? [{ query, volume: interaction.options.getInteger(`volume${index}`) ?? 100 }] : [];
    }) : undefined,
    query: action === 'add' ? interaction.options.getString('query') ?? undefined : undefined,
    queueIndex: action === 'add' ? (interaction.options.getInteger('position') === null ? undefined : interaction.options.getInteger('position')! - 1) : undefined,
    trackId: action === 'remove' || action === 'volume' || action === 'mute' ? interaction.options.getString('track', true) : action === 'pause' || action === 'resume' ? interaction.options.getString('track') ?? undefined : undefined,
    volume: action === 'volume' ? interaction.options.getInteger('value', true) : action === 'add' ? interaction.options.getInteger('volume') ?? 100 : undefined,
    muted: action === 'mute' ? interaction.options.getBoolean('muted') ?? true : undefined
  };
  if (action === 'start' && !voice) { await interaction.editReply('Conecte-se a um canal de voz para iniciar o mixer.'); return; }
  const result = await executeMixer(client, actionByName[action], input);
  await interaction.editReply(result.message);
}
