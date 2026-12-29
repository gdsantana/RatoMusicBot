import { useEffect, useRef } from "react";

type KeyPress = Pick<KeyboardEvent, "altKey" | "code" | "ctrlKey" | "key" | "metaKey" | "shiftKey">;

export type PlayerShortcut =
  | { type: "toggle" | "skip" | "mute" | "toggleChannel" | "soundpad" | "help" }
  | { type: "volume"; step: number }
  | { type: "channel"; index: number };

export type SoundpadShortcut = { type: "play"; index: number } | { type: "page"; step: number };

export const VOLUME_STEP = 5;
/** Each sound of a page has a number. Ctrl+9 and Ctrl+0 stay with the browser. */
export const SOUNDS_PER_PAGE = 8;

const LETTERS: Record<string, PlayerShortcut> = {
  k: { type: "toggle" },
  " ": { type: "toggle" },
  n: { type: "skip" },
  m: { type: "mute" },
  p: { type: "toggleChannel" },
  s: { type: "soundpad" },
};

/** Keys without modifiers, which control the music. */
export function getPlayerShortcut(event: KeyPress): PlayerShortcut | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (event.key === "?") return { type: "help" };
  // "+" shares its key with "=" on most layouts, so Shift is optional.
  if (event.key === "+" || event.key === "=") return { type: "volume", step: VOLUME_STEP };
  if (event.key === "-") return { type: "volume", step: -VOLUME_STEP };
  const digit = getDigit(event);
  if (digit >= 1 && digit <= 4) return { type: "channel", index: digit - 1 };
  if (event.shiftKey) return null;
  return LETTERS[event.key.toLowerCase()] ?? null;
}

/** Keys with Ctrl, which type nothing and so also work in the search of the soundpad. */
export function getSoundpadShortcut(event: KeyPress): SoundpadShortcut | null {
  if (!event.ctrlKey || event.metaKey || event.altKey) return null;
  // Some layouts only type a period with Shift.
  if (event.key === ",") return { type: "page", step: -1 };
  if (event.key === ".") return { type: "page", step: 1 };
  if (event.shiftKey) return null;
  const digit = getDigit(event);
  return digit >= 1 && digit <= SOUNDS_PER_PAGE ? { type: "play", index: digit - 1 } : null;
}

export function changeVolume(volume: number, step: number): number {
  return Math.min(100, Math.max(0, volume + step));
}

/** Some layouts, such as AZERTY, only type digits with Shift, so the position of the key also counts. */
function getDigit(event: KeyPress): number {
  if (/^\d$/.test(event.key)) return Number(event.key);
  return event.shiftKey ? NaN : Number(event.code.match(/^Digit(\d)$/)?.[1] ?? NaN);
}

// Modal dialogs cover the player.
const MODAL = "[role=alertdialog], [aria-modal=true]";
// Letters typed here are text, or pick an option of an open menu.
const IGNORED = `${MODAL}, input:not([type=range], [type=checkbox]), textarea, select, [contenteditable]:not([contenteditable=false]), [role=menu], [role=listbox]`;
// Space already activates these.
const ACTIVATED_BY_SPACE = "a, button, input, summary, [role=button]";

const SINGLE_KEYS_OFF = "rato-single-key-shortcuts-off";

/** Speech input can press letters by accident, so this browser may turn the keys without Ctrl off. */
export function areSingleKeysOn(): boolean {
  try {
    return localStorage.getItem(SINGLE_KEYS_OFF) === null;
  } catch {
    return true;
  }
}

export function setSingleKeysOn(on: boolean) {
  try {
    if (on) localStorage.removeItem(SINGLE_KEYS_OFF);
    else localStorage.setItem(SINGLE_KEYS_OFF, "1");
  } catch {
    // Without storage the shortcuts stay on.
  }
}

/**
 * Calls the handler for the shortcuts of the player. It returns true when it used the shortcut.
 * Holding a key only repeats the volume.
 */
export function usePlayerShortcuts(handler: (shortcut: PlayerShortcut) => boolean, enabled = true) {
  useKeyDown((event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.isComposing || target?.closest(IGNORED) || (event.key === " " && target?.closest(ACTIVATED_BY_SPACE))) return false;
    const shortcut = getPlayerShortcut(event);
    if (!shortcut) return false;
    // The help is the only way back to the setting when its button does not fit the screen.
    if (shortcut.type !== "help" && !areSingleKeysOn()) return false;
    return (event.repeat && shortcut.type !== "volume") || handler(shortcut);
  }, enabled);
}

/** Calls the handler for the shortcuts of the soundpad, once for each press. */
export function useSoundpadShortcuts(handler: (shortcut: SoundpadShortcut) => void) {
  useKeyDown((event) => {
    if (event.target instanceof Element && event.target.closest(MODAL)) return false;
    const shortcut = getSoundpadShortcut(event);
    if (!shortcut) return false;
    if (!event.repeat) handler(shortcut);
    return true;
  }, true);
}

function useKeyDown(handler: (event: KeyboardEvent) => boolean, enabled: boolean) {
  const latest = useRef(handler);
  useEffect(() => { latest.current = handler; });

  useEffect(() => {
    if (!enabled) return;
    const listener = (event: KeyboardEvent) => {
      if (!latest.current(event)) return;
      event.preventDefault();
      // The server and channel selectors keep the focus after a choice, and a letter would change it.
      event.stopPropagation();
    };
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, [enabled]);
}
