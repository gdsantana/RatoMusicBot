export type SoundpadSound = {
  category: string;
  durationMs: number;
  gain: number;
  id: string;
  name: string;
  source: "default" | "custom";
};

export type SoundpadCatalogResponse = {
  ok: true;
  data: { sounds: SoundpadSound[] };
};

/** Live state published by the bot inside the playback snapshot. */
export type SoundpadState = {
  activeEffects: { id: string; soundId: string }[];
  volume: number;
};
