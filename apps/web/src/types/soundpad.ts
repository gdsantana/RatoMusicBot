export type SoundpadSound = {
  category: string;
  durationMs: number;
  /** Whether the current user may edit and remove it. Absent in built-in sounds. */
  editable?: boolean;
  gain: number;
  id: string;
  name: string;
  source: "default" | "custom";
};

export type SoundpadCatalogResponse = {
  ok: true;
  data: {
    /** The custom sounds could not be loaded; the built-in ones still work. */
    customUnavailable: boolean;
    permissions: { canPlay: boolean };
    sounds: SoundpadSound[];
  };
};

/** Live state published by the bot inside the playback snapshot. */
export type SoundpadState = {
  activeEffects: { id: string; soundId: string }[];
  volume: number;
};
