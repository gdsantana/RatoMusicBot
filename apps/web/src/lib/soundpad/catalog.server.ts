import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_SOUNDS } from "@/lib/soundpad/default-sounds";
import { parseWav } from "@/lib/soundpad/wav";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { SoundpadSound } from "@/types/soundpad";

export const SOUNDPAD_BUCKET = "soundpad";
export const SOUND_COLUMNS = "id, name, category, gain, duration_ms, storage_path, created_by";

const MAX_CACHE_BYTES = 32 * 1024 * 1024;

export type SoundRow = {
  category: string;
  created_by: string | null;
  duration_ms: number;
  gain: number;
  id: string;
  name: string;
  storage_path: string;
};

export function toSound(row: SoundRow, editable: boolean): SoundpadSound {
  return { category: row.category, durationMs: row.duration_ms, editable, gain: row.gain, id: row.id, name: row.name, source: "custom" };
}

/** With an authorId, only that user's sounds are marked as editable. */
export async function listCustomSounds(supabase: SupabaseClient, guildId: string, authorId?: string): Promise<SoundpadSound[]> {
  const { data, error } = await supabase
    .from("soundpad_sounds")
    .select(SOUND_COLUMNS)
    .eq("guild_id", guildId)
    .order("name", { ascending: true });

  if (error) throw new Error(`Failed to load soundpad sounds: ${error.message}`);
  return (data as SoundRow[]).map((row) => toSound(row, !authorId || row.created_by === authorId));
}

/** Looks the sound up on every call, so removed sounds and other guilds' sounds never play from the cache. */
export async function loadSound(supabase: SupabaseClient, guildId: string, soundId: string): Promise<{ gain: number; pcm: Uint8Array } | null> {
  const builtIn = DEFAULT_SOUNDS.find((sound) => sound.id === soundId);
  if (builtIn) {
    const pcm = await cached(builtIn.id, () => readFile(join(process.cwd(), "assets", "soundpad", `${builtIn.id}.wav`)));
    return { gain: builtIn.gain, pcm };
  }

  if (!/^[0-9a-f-]{36}$/i.test(soundId)) return null;
  const { data, error } = await supabase
    .from("soundpad_sounds")
    .select(SOUND_COLUMNS)
    .eq("guild_id", guildId)
    .eq("id", soundId)
    .maybeSingle();

  if (error) throw new Error(`Failed to load soundpad sound: ${error.message}`);
  if (!data) return null;

  const row = data as SoundRow;
  const pcm = await cached(row.id, async () => {
    const file = await createSupabaseAdminClient().storage.from(SOUNDPAD_BUCKET).download(row.storage_path);
    if (file.error) throw new Error(`Failed to download soundpad sound: ${file.error.message}`);
    return new Uint8Array(await file.data.arrayBuffer());
  });
  return { gain: row.gain, pcm };
}

// Audio never changes for a given ID. A Map keeps insertion order, so the first entry is the least recently used.
const cache = new Map<string, Uint8Array>();
let cacheBytes = 0;

async function cached(id: string, readWav: () => Promise<Uint8Array>): Promise<Uint8Array> {
  const pcm = cache.get(id) ?? parseWav(await readWav()).pcm;
  // Checked again after the await: a concurrent first play may have stored it already.
  if (!cache.delete(id)) cacheBytes += pcm.byteLength;
  cache.set(id, pcm);

  for (const [oldId, oldPcm] of cache) {
    if (cacheBytes <= MAX_CACHE_BYTES) break;
    cache.delete(oldId);
    cacheBytes -= oldPcm.byteLength;
  }
  return pcm;
}
