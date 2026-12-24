import { entersState, VoiceConnectionStatus } from '@discordjs/voice';
import type { Client } from 'discord.js';

import { isEffectPcm } from './mixer/soundpad-channel';
import { getQueue } from './queue-manager';
import { connectToVoiceChannelById, VoiceConnectionServiceError } from './voice-connection-service';

const CONNECT_TIMEOUT_MS = 10_000;

export type PlaySoundInput = { guildId: string; voiceChannelId?: string; soundId: string; pcm: Buffer; gain: number };
export type PlaySoundResult = { ok: true; id: string } | { ok: false; code: string; status: number; message: string };

const fail = (code: string, status: number, message: string): PlaySoundResult => ({ ok: false, code, status, message });

/** Plays where the bot already is. Only when it is in no channel does it join the requested one. */
export async function playSound(client: Client, input: PlaySoundInput, connectTimeoutMs = CONNECT_TIMEOUT_MS): Promise<PlaySoundResult> {
  // Checked first, so an invalid request never brings the bot into a channel.
  if (!isEffectPcm(input.pcm)) return fail('INVALID_PCM', 400, 'O áudio do efeito é inválido.');

  let queue = getQueue(input.guildId);
  const joined = !queue;
  if (!queue) {
    if (!input.voiceChannelId) return fail('VOICE_CHANNEL_REQUIRED', 409, 'Escolha um canal de voz para o bot entrar.');
    try {
      queue = (await connectToVoiceChannelById(client, input.guildId, input.voiceChannelId)).queue;
    } catch (error) {
      if (error instanceof VoiceConnectionServiceError) return fail(error.code, error.statusCode, error.message);
      throw error;
    }
  }

  try {
    await entersState(queue.connection, VoiceConnectionStatus.Ready, connectTimeoutMs);
  } catch {
    // Someone may have started a song meanwhile; that queue is no longer ours to close.
    if (joined && !queue.currentSong && !queue.songs.length) queue.destroy();
    return fail('VOICE_CONNECTION_FAILED', 502, 'Não foi possível conectar ao canal de voz.');
  }

  const result = queue.playEffect(input.soundId, input.pcm, input.gain);
  if (result.ok) return result;
  return result.code === 'EFFECT_LIMIT'
    ? fail(result.code, 409, 'Limite de efeitos simultâneos atingido.')
    : fail(result.code, 409, 'O bot está trocando de música ou reconectando.');
}
