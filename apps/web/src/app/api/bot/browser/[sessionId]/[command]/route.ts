import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getJsonBody, toJsonResponse } from "@/lib/api/bot-route";
import { requirePlatformAccess } from "@/lib/auth/permissions";
import { fetchBotApi } from "@/lib/bot-api";
import { fetchPlaybackCommand, signBrowserPlayback } from "@/lib/operational-logs.server";

const ALLOWED_POST_COMMANDS = new Set(["loop", "play", "queue-move", "queue-play-now", "queue-remove", "skip", "stop"]);

type RouteContext = {
  params: Promise<{
    command: string;
    sessionId: string;
  }>;
};

function isValidSessionId(sessionId: string): boolean {
  return /^[a-zA-Z0-9_-]{8,80}$/.test(sessionId);
}

function getInvalidSessionResponse() {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INVALID_BROWSER_SESSION",
        message: "A valid browser session id is required.",
      },
    },
    { status: 400 },
  );
}

export async function GET(request: Request, context: RouteContext) {
  const { command, sessionId } = await context.params;

  if (command !== "queue") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "COMMAND_NOT_FOUND",
          message: "Command is not supported.",
        },
      },
      { status: 404 },
    );
  }

  if (!isValidSessionId(sessionId)) {
    return getInvalidSessionResponse();
  }

  const permission = await requirePlatformAccess();

  if (!permission.ok) {
    return permission.response;
  }

  return toJsonResponse(await fetchBotApi(`/browser/${sessionId}/queue`));
}

export async function POST(request: Request, context: RouteContext) {
  const { command, sessionId } = await context.params;

  if (!ALLOWED_POST_COMMANDS.has(command)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "COMMAND_NOT_FOUND",
          message: "Command is not supported.",
        },
      },
      { status: 404 },
    );
  }

  if (!isValidSessionId(sessionId)) {
    return getInvalidSessionResponse();
  }

  const body = await getJsonBody(request);
  const permission = await requirePlatformAccess();

  if (!permission.ok) {
    return permission.response;
  }

  if (command === "play") {
    const playRequestId = randomUUID();
    const response = await fetchPlaybackCommand(`/browser/${sessionId}/play`, body, {
      playRequestId,
      signal: request.signal,
    });
    if (!response.ok) return response;

    const payload = await response.json();
    const proof = signBrowserPlayback(playRequestId, permission.context.user.id);
    return NextResponse.json({
      ...payload,
      data: { ...payload.data, telemetry: proof ? { playRequestId, proof } : undefined },
    });
  }

  const response = await fetchBotApi(`/browser/${sessionId}/${command}`, {
    body: JSON.stringify(body),
    method: "POST",
  });

  return toJsonResponse(response);
}
