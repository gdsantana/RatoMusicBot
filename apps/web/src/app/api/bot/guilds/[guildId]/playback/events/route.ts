import { requireGuildPermission } from "@/lib/auth/permissions";
import { fetchBotApi } from "@/lib/bot-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();

        if (done) {
          request.signal.removeEventListener("abort", abortUpstream);
          controller.close();
          return;
        }

        controller.enqueue(value);
      } catch (error) {
        if (!abortController.signal.aborted) {
          controller.error(error);
        } else {
          controller.close();
        }

        request.signal.removeEventListener("abort", abortUpstream);
      }
    },
    async cancel() {
      abortController.abort();
      request.signal.removeEventListener("abort", abortUpstream);
      await reader.cancel();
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
