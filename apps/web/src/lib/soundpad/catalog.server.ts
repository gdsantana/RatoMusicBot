import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_SOUNDS } from "@/lib/soundpad/default-sounds";
import { BYTES_PER_SECOND, parseWav } from "@/lib/soundpad/wav";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { TtlCache } from "@/lib/ttl-cache";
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

// Every write goes through this server and drops the guild's list. Rows changed directly in
// Supabase are found by the background refresh, on the first read after this time.
const REFRESH_AFTER_MS = 30_000;
const TTL_MS = 24 * 60 * 60 * 1000;
const WARM_DOWNLOADS = 3;

// Route handlers may be separate bundles in the same process.
const shared = globalThis as typeof globalThis & {
  __ratoSoundpad?: {
    /** PCM by sound ID, which never changes. A Map keeps insertion order, so the first entry is the least recently used. */
    audio: Map<string, Uint8Array>;
    audioBytes: number;
    loading: Map<string, Promise<Uint8Array>>;
    /** Custom sounds by guild. */
    rows: TtlCache<SoundRow[]>;
  };
};
const state = (shared.__ratoSoundpad ??= {
  audio: new Map(),
  audioBytes: 0,
  loading: new Map(),
  rows: new TtlCache({ maxEntries: 500, refreshAfterMs: REFRESH_AFTER_MS, ttlMs: TTL_MS }),
});

/** The caller must have checked the guild permission. With an authorId, only that user's sounds are marked as editable. */
export async function listCustomSounds(guildId: string, authorId?: string): Promise<SoundpadSound[]> {
  return (await getRows(guildId)).map((row) => toSound(row, !authorId || row.created_by === authorId));
}

/** The caller must have checked the guild permission. The list is per guild, so sounds of other guilds are never found. */
export async function loadSound(guildId: string, soundId: string): Promise<{ gain: number; pcm: Uint8Array } | null> {
  const builtIn = DEFAULT_SOUNDS.find((sound) => sound.id === soundId);
  if (builtIn) return { gain: builtIn.gain, pcm: await loadBuiltIn(builtIn.id) };

  if (!/^[0-9a-f-]{36}$/i.test(soundId)) return null;
  const find = (rows: SoundRow[]) => rows.find((row) => row.id === soundId);
  // It may have been added after the list was loaded.
  const row = find(await getRows(guildId)) ?? find(await getRows(guildId, 0));
  return row ? { gain: row.gain, pcm: await loadCustom(row) } : null;
}

/** Loads the audio of the guild while it fits in memory, so the first play of a sound does not wait for the download. */
export async function warmSounds(guildId: string): Promise<void> {
  try {
    let room = MAX_CACHE_BYTES - state.audioBytes;
    const missing = (await getRows(guildId)).filter((row) => {
      const bytes = (row.duration_ms / 1000) * BYTES_PER_SECOND;
      if (state.audio.has(row.id) || bytes > room) return false;
      room -= bytes;
      return true;
    });
    await Promise.all([
      ...DEFAULT_SOUNDS.map((sound) => loadBuiltIn(sound.id)),
      ...Array.from({ length: WARM_DOWNLOADS }, async () => {
        for (let row = missing.shift(); row; row = missing.shift()) await loadCustom(row);
      }),
    ]);
  } catch (error) {
    // Only an optimization: playing the sound loads it again and reports the failure.
    console.warn("[Soundpad Warm-up Failed]", error instanceof Error ? error.message : error);
  }
}

/** Call after every write. Loads the list again, so the next read finds the change. */
export function invalidateSounds(guildId: string): void {
  state.rows.delete(guildId);
  void getRows(guildId).catch(() => {});
}

export function rememberAudio(id: string, pcm: Uint8Array): void {
  forgetAudio(id);
  state.audio.set(id, pcm);
  state.audioBytes += pcm.byteLength;

  for (const oldId of state.audio.keys()) {
    if (state.audioBytes <= MAX_CACHE_BYTES) break;
    forgetAudio(oldId);
  }
}

export function forgetAudio(id: string): void {
  state.audioBytes -= state.audio.get(id)?.byteLength ?? 0;
  state.audio.delete(id);
}

/** Read with the admin client because every member shares the result: what one session may see must not decide for the others. */
function getRows(guildId: string, maxAgeMs?: number): Promise<SoundRow[]> {
  return state.rows.get(guildId, async () => {
    const { data, error } = await createSupabaseAdminClient()
      .from("soundpad_sounds")
      .select(SOUND_COLUMNS)
      .eq("guild_id", guildId)
      .order("name", { ascending: true });

    if (error) throw new Error(`Failed to load soundpad sounds: ${error.message}`);
    return data as SoundRow[];
  }, maxAgeMs);
}

function loadBuiltIn(id: string): Promise<Uint8Array> {
  return loadAudio(id, () => readFile(join(process.cwd(), "assets", "soundpad", `${id}.wav`)));
}

function loadCustom(row: SoundRow): Promise<Uint8Array> {
  return loadAudio(row.id, async () => {
    const file = await createSupabaseAdminClient().storage.from(SOUNDPAD_BUCKET).download(row.storage_path);
    if (file.error) throw new Error(`Failed to download soundpad sound: ${file.error.message}`);
    return new Uint8Array(await file.data.arrayBuffer());
  });
}

/** Simultaneous plays of a sound share one read. */
async function loadAudio(id: string, readWav: () => Promise<Uint8Array>): Promise<Uint8Array> {
  const known = state.audio.get(id);
  if (known) {
    // Marks it as the most recently used.
    rememberAudio(id, known);
    return known;
  }

  const running = state.loading.get(id);
  if (running) return running;

  const loading = readWav()
    .then((wav) => {
      const { pcm } = parseWav(wav);
      rememberAudio(id, pcm);
      return pcm;
    })
    .finally(() => state.loading.delete(id));
  state.loading.set(id, loading);
  return loading;
}
