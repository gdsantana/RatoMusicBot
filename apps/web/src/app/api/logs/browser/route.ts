import { requirePlatformAccess } from "@/lib/auth/permissions";
import { readBrowserPlaybackId, recordWebLog } from "@/lib/operational-logs.server";

const events = {
  PLAYBACK_STARTED: { level: "info", message: "Browser audio player started" },
  AUTOPLAY_BLOCKED: { level: "warn", message: "Browser blocked autoplay" },
  MEDIA_NETWORK_ERROR: { level: "error", message: "Browser audio player reported a network error" },
  MEDIA_DECODE_ERROR: { level: "error", message: "Browser could not decode the audio" },
  MEDIA_UNSUPPORTED: { level: "error", message: "Browser could not use the audio source" },
  MEDIA_PLAY_ERROR: { level: "error", message: "Browser could not start the audio" },
} as const;

const quotas = new Map<string, { count: number; expires: number }>();

export async function POST(request: Request) {
  const permission = await requirePlatformAccess();
  if (!permission.ok) return permission.response;

  const { id: userId } = permission.context.user;
  const now = Date.now();
  for (const [id, quota] of quotas) {
    if (quota.expires <= now) quotas.delete(id);
  }
  const quota = quotas.get(userId);
  if ((quota && quota.count >= 30) || (!quota && quotas.size >= 1000)) {
    return new Response(null, { status: 429 });
  }
  quotas.set(userId, { count: (quota?.count ?? 0) + 1, expires: quota?.expires ?? now + 60_000 });

  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });

  let length = 0;
  let json = "";
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 1024) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      json += decoder.decode(value, { stream: true });
    }
    json += decoder.decode();

    const body = JSON.parse(json);
    if (!body || typeof body.code !== "string" || !Object.hasOwn(events, body.code)) {
      return new Response(null, { status: 400 });
    }
    const playRequestId = readBrowserPlaybackId(body.playRequestId, body.proof, userId);
    if (!playRequestId) return new Response(null, { status: 403 });

    recordWebLog({
      ...events[body.code as keyof typeof events],
      code: body.code,
      source: "browser",
      stage: "player",
      play_request_id: playRequestId,
    });
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 400 });
  } finally {
    reader.releaseLock();
  }
}
