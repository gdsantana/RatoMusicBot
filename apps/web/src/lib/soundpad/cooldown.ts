export const COOLDOWN_MS = 500;
const lastTrigger = new Map<string, number>();

/** Returns false while the user is still cooling down. State is per web process. */
export function takeCooldown(userId: string, now = Date.now()): boolean {
  const last = lastTrigger.get(userId);
  if (last !== undefined && now - last < COOLDOWN_MS) return false;

  if (lastTrigger.size >= 1000) {
    for (const [id, time] of lastTrigger) if (now - time >= COOLDOWN_MS) lastTrigger.delete(id);
  }
  lastTrigger.set(userId, now);
  return true;
}
