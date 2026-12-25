import "server-only";

import { randomUUID } from "node:crypto";
import { forgetAudio, invalidateSounds, rememberAudio, SOUND_COLUMNS, SOUNDPAD_BUCKET, toSound, type SoundRow } from "@/lib/soundpad/catalog.server";
import { MAX_CATEGORY_LENGTH, MAX_CUSTOM_SOUNDS, MAX_NAME_LENGTH } from "@/lib/soundpad/limits";
import { encodeWav, parseWav } from "@/lib/soundpad/wav";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { SoundpadSound } from "@/types/soundpad";

// The admin client bypasses RLS: callers must check the guild permission first, and every query here filters by guild.

type SaveError = "SOUND_LIMIT" | "SOUND_NAME_TAKEN" | "SOUND_NOT_FOUND" | "SOUND_SAVE_FAILED";
type SaveResult = { ok: true; sound: SoundpadSound } | { ok: false; code: SaveError };
export type SoundChanges = { category?: string; gain?: number; name?: string };

const UNIQUE_VIOLATION = "23505";

/** Returns null unless the text fits the limit and has no control characters. */
export function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= maxLength && !/\p{Cc}/u.test(text) ? text : null;
}
export const cleanName = (value: unknown) => cleanText(value, MAX_NAME_LENGTH);
export const cleanCategory = (value: unknown) => cleanText(value, MAX_CATEGORY_LENGTH);

/** Tells why a new sound would be refused, or null. The unique index still has the final say on the name. */
export async function checkNewSound(guildId: string, name: string): Promise<SaveError | null> {
  const { data, error } = await createSupabaseAdminClient().from("soundpad_sounds").select("name").eq("guild_id", guildId);
  if (error || !data) return saveFailed("check", error).code;
  if (data.length >= MAX_CUSTOM_SOUNDS) return "SOUND_LIMIT";
  return (data as { name: string }[]).some((sound) => sound.name.toLowerCase() === name.toLowerCase()) ? "SOUND_NAME_TAKEN" : null;
}

/** Throws WavError when the audio is not acceptable. */
export async function createSound(input: { category: string; guildId: string; name: string; userId: string; wav: Uint8Array }): Promise<SaveResult> {
  const { durationMs, pcm } = parseWav(input.wav);
  // Rebuilt from the samples, so metadata and extra chunks from the original file are never stored.
  const file = encodeWav(pcm);
  const supabase = createSupabaseAdminClient();

  // Two simultaneous uploads may exceed the limit by one, which is fine for a usage limit.
  const refusal = await checkNewSound(input.guildId, input.name);
  if (refusal) return { ok: false, code: refusal };

  const id = randomUUID();
  const path = `${input.guildId}/${id}.wav`;
  const bucket = supabase.storage.from(SOUNDPAD_BUCKET);
  const { error: uploadError } = await bucket.upload(path, file, { contentType: "audio/wav" });
  if (uploadError) return saveFailed("upload", uploadError);

  const { data, error } = await supabase
    .from("soundpad_sounds")
    .insert({
      category: input.category,
      created_by: input.userId,
      duration_ms: durationMs,
      guild_id: input.guildId,
      id,
      name: input.name,
      size_bytes: file.byteLength,
      storage_path: path,
    })
    .select(SOUND_COLUMNS)
    .single();

  invalidateSounds(input.guildId);
  if (error) {
    if (error.code === UNIQUE_VIOLATION) {
      await removeFile(path);
      return { ok: false, code: "SOUND_NAME_TAKEN" };
    }
    // A lost response may hide a committed row. A row without its file would be listed but never play.
    const { error: undoError } = await supabase.from("soundpad_sounds").delete().eq("guild_id", input.guildId).eq("id", id);
    if (undoError) console.warn("[Soundpad Upload Not Undone]", path, undoError.message);
    else await removeFile(path);
    invalidateSounds(input.guildId);
    return saveFailed("insert", error);
  }
  rememberAudio(id, pcm);
  return { ok: true, sound: toSound(data as SoundRow, true) };
}

/** With an authorId, sounds sent by anyone else count as not found. */
export async function updateSound(guildId: string, soundId: string, changes: SoundChanges, authorId?: string): Promise<SaveResult> {
  const query = createSupabaseAdminClient()
    .from("soundpad_sounds")
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("guild_id", guildId)
    .eq("id", soundId);
  const { data, error } = await (authorId ? query.eq("created_by", authorId) : query).select(SOUND_COLUMNS).maybeSingle();

  invalidateSounds(guildId);
  if (error) return error.code === UNIQUE_VIOLATION ? { ok: false, code: "SOUND_NAME_TAKEN" } : saveFailed("update", error);
  return data ? { ok: true, sound: toSound(data as SoundRow, true) } : { ok: false, code: "SOUND_NOT_FOUND" };
}

/** With an authorId, sounds sent by anyone else count as not found. */
export async function deleteSound(guildId: string, soundId: string, authorId?: string): Promise<{ ok: true } | { ok: false; code: SaveError }> {
  const query = createSupabaseAdminClient().from("soundpad_sounds").delete().eq("guild_id", guildId).eq("id", soundId);
  const { data, error } = await (authorId ? query.eq("created_by", authorId) : query).select("storage_path").maybeSingle();

  invalidateSounds(guildId);
  if (error) return saveFailed("delete", error);
  if (!data) return { ok: false, code: "SOUND_NOT_FOUND" };
  forgetAudio(soundId);
  // The row is gone, so the sound is already unavailable even if its file stays behind.
  await removeFile((data as { storage_path: string }).storage_path);
  return { ok: true };
}

async function removeFile(path: string): Promise<void> {
  const { error } = await createSupabaseAdminClient().storage.from(SOUNDPAD_BUCKET).remove([path]);
  if (error) console.warn("[Soundpad File Orphaned]", path, error.message);
}

function saveFailed(step: string, error: { message: string } | null): { ok: false; code: "SOUND_SAVE_FAILED" } {
  console.warn("[Soundpad Save Failed]", step, error?.message);
  return { ok: false, code: "SOUND_SAVE_FAILED" };
}
