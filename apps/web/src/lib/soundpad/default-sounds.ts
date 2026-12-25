import type { SoundpadSound } from "@/types/soundpad";

/**
 * Sounds available to every guild. Files live in apps/web/assets/soundpad/<id>.wav and are
 * original, synthesized by apps/web/scripts/generate-default-sounds.mjs, so they carry no
 * third-party license. The dashboard translates their names and categories by ID.
 */
export const DEFAULT_SOUNDS: readonly SoundpadSound[] = [
  { id: "airhorn", name: "Air horn", category: "alerts", gain: 0.8, durationMs: 1100, source: "default" },
  { id: "correct", name: "Correct", category: "alerts", gain: 0.8, durationMs: 700, source: "default" },
  { id: "wrong", name: "Wrong", category: "alerts", gain: 0.8, durationMs: 800, source: "default" },
  { id: "rimshot", name: "Rimshot", category: "comedy", gain: 0.9, durationMs: 1300, source: "default" },
  { id: "sad-trombone", name: "Sad trombone", category: "comedy", gain: 0.8, durationMs: 2200, source: "default" },
  { id: "laser", name: "Laser", category: "effects", gain: 0.7, durationMs: 500, source: "default" },
];
