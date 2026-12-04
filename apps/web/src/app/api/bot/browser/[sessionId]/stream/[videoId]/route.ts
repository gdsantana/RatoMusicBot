import { NextResponse } from "next/server";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { fetchBotApi } from "@/lib/bot-api";
import { recordWebLog } from "@/lib/operational-logs.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    sessionId: string;
    videoId: string;
  }>;
};

function copyAudioHeaders(response: Response): Headers {
  const headers = new Headers();

  for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "cache-control"]) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }

  if (!headers.has("cache-control")) {
    headers.set("cache-control", "no-store");
  }

  return headers;
}

export async function GET(request: Request, context: RouteContext) {
  const { sessionId, videoId } = await context.params;

  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(sessionId) || !/^[a-zA-Z0-9_-]{6,32}$/.test(videoId)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_BROWSER_STREAM",
          message: "A valid browser stream URL is required.",
        },
      },
      { status: 400 },
    );
  }

  const permission = await requirePlatformAccess();

  if (!permission.ok) {
    return permission.response;
  }

  const headers = new Headers();
  const range = request.headers.get("range");
  if (range) headers.set("range", range);

  const requestedId = new URL(request.url).searchParams.get("play");
  const playRequestId = requestedId && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestedId)
    ? requestedId : undefined;
  const logContext = { source: "web_server" as const, stage: "proxy", video_id: videoId, play_request_id: playRequestId };
  let response: Response;
  try {
    response = await fetchBotApi(`/browser/${sessionId}/stream/${videoId}`, {
      headers,
      method: "GET",
      signal: request.signal,
    });
  } catch {
    if (!request.signal.aborted) {
      recordWebLog({ ...logContext, level: "error", code: "BOT_STREAM_UNAVAILABLE", message: "Could not reach the bot audio endpoint" });
    }
    return new Response(null, { status: 502 });
  }

  if (response.status === 416) {
    return new Response(response.body, {
      headers: copyAudioHeaders(response),
      status: response.status,
    });
  }

  const contentType = response.headers.get("content-type")?.toLowerCase();
  if (!response.ok || !response.body || contentType?.startsWith("text/html") || contentType?.startsWith("application/json")) {
    const data = await response.json().catch(() => null);
    if (data?.ok === false && typeof data.error?.code === "string" && !response.ok) {
      return NextResponse.json(data, { status: response.status });
    }
    if (!request.signal.aborted) {
      recordWebLog({ ...logContext, level: "error", code: "BOT_STREAM_INVALID_RESPONSE",
        message: "Bot returned an invalid audio response", http_status: response.status });
    }
    return new Response(null, { status: 502 });
  }

  const interruption = {
    ...logContext,
    level: "error" as const,
    code: "BOT_STREAM_INTERRUPTED",
    message: "Audio transfer from the bot ended unexpectedly",
  };
  const diagnostic = Promise.withResolvers<typeof interruption | null>();
  recordWebLog(diagnostic.promise);
  const suppressDiagnostic = () => diagnostic.resolve(null);
  request.signal.addEventListener("abort", suppressDiagnostic, { once: true });
  if (request.signal.aborted) suppressDiagnostic();

  const reader = response.body.getReader();
  let canceled = false;
  function finish(log: typeof interruption | null) {
    request.signal.removeEventListener("abort", suppressDiagnostic);
    diagnostic.resolve(log);
  }
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await reader.read();
        if (chunk.done) {
          finish(null);
          controller.close();
        } else {
          controller.enqueue(chunk.value);
        }
      } catch (error) {
        if (canceled) return;
        finish(request.signal.aborted ? null : interruption);
        controller.error(error);
      }
    },
    async cancel() {
      canceled = true;
      finish(null);
      await reader.cancel();
    },
  });
  return new Response(body, {
    headers: copyAudioHeaders(response),
    status: response.status,
  });
}
