import { getAccess } from "@/lib/auth/access";
import { hasGuildPermission, requireGuildPermission } from "@/lib/auth/permissions";
import { fetchBotApi } from "@/lib/bot-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Shorter than the access cache TTL: while a dashboard is open, commands never wait for Supabase.
const ACCESS_CHECK_INTERVAL_MS = 40_000;
// Supabase refreshes tokens in their last 90 seconds, so the reconnection gets a new one.
const SESSION_EXPIRY_MARGIN_MS = 60_000;
const MAX_TIMEOUT_MS = 2_147_483_647;

type RouteContext = {
  params: Promise<{
    guildId: string;
  }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { guildId } = await context.params;

  if (!/^[0-9]+$/.test(guildId)) {
    return Response.json({ ok: false, error: { code: "INVALID_GUILD_ID" } }, { status: 400 });
  }

  const permission = await requireGuildPermission(guildId, "read_queue");

  if (!permission.ok) {
    return permission.response;
  }

  if (request.signal.aborted) {
    return new Response(null, { status: 499 });
  }

  const abortController = new AbortController();
  const abortUpstream = () => abortController.abort();
  request.signal.addEventListener("abort", abortUpstream, { once: true });

  if (request.signal.aborted) {
    abortUpstream();
  }

  let upstream: Response;

  try {
    upstream = await fetchBotApi(`/guilds/${guildId}/playback/events`, {
      headers: { Accept: "text/event-stream" },
      signal: abortController.signal,
    });
  } catch {
    request.signal.removeEventListener("abort", abortUpstream);
    return Response.json({ ok: false, error: { code: "BOT_API_UNAVAILABLE" } }, { status: 502 });
  }

  if (!upstream.ok || !upstream.body || !upstream.headers.get("content-type")?.toLowerCase().startsWith("text/event-stream")) {
    await upstream.body?.cancel();
    request.signal.removeEventListener("abort", abortUpstream);
    return Response.json({ ok: false, error: { code: "BOT_API_SSE_UNAVAILABLE" } }, { status: 502 });
  }

  const reader = upstream.body.getReader();
  const { accessToken, expiresAt } = permission.context;
  let accessTimer: NodeJS.Timeout | undefined;
  let expiryTimer: NodeJS.Timeout | undefined;
  let finished = false;

  function finish(controller?: ReadableStreamDefaultController<Uint8Array>, error?: unknown) {
    if (finished) return;
    finished = true;
    clearInterval(accessTimer);
    clearTimeout(expiryTimer);
    request.signal.removeEventListener("abort", abortUpstream);
    if (error === undefined) controller?.close();
    else controller?.error(error);
    abortUpstream();
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("retry: 1000\n\n"));

      accessTimer = setInterval(async () => {
        try {
          const access = await getAccess(accessToken, ACCESS_CHECK_INTERVAL_MS - 5000);
          if (!access.ok || !hasGuildPermission(access.memberships.get(guildId), "read_queue")) finish(controller);
        } catch {
          // Supabase is unreachable. The access cache expires by itself and commands check again.
        }
      }, ACCESS_CHECK_INTERVAL_MS);

      // The browser reconnects and goes through the regular session refresh.
      const lifetime = expiresAt * 1000 - Date.now() - SESSION_EXPIRY_MARGIN_MS;
      expiryTimer = setTimeout(() => finish(controller), Math.min(Math.max(lifetime, 1000), MAX_TIMEOUT_MS));
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();

        if (done) finish(controller);
        else if (!finished) controller.enqueue(value);
      } catch (error) {
        finish(controller, abortController.signal.aborted ? undefined : error);
      }
    },
    cancel() {
      finish();
    },
  });

  return new Response(stream, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Content-Type": "text/event-stream; charset=utf-8",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
