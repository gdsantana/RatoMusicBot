import { NextResponse } from "next/server";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { fetchBotApi } from "@/lib/bot-api";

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

  const response = await fetchBotApi(`/browser/${sessionId}/stream/${videoId}`, {
    headers,
    method: "GET",
    signal: request.signal,
  });

  if (response.status === 416) {
    return new Response(response.body, {
      headers: copyAudioHeaders(response),
      status: response.status,
    });
  }

  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({
      ok: false,
      error: {
        code: "BOT_STREAM_FAILED",
        message: `Bot API returned HTTP ${response.status}`,
      },
    }));

    return NextResponse.json(data, { status: response.status });
  }

  return new Response(response.body, {
    headers: copyAudioHeaders(response),
    status: response.status,
  });
}
