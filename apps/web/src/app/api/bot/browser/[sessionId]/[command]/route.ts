import { NextResponse } from "next/server";
import { getGuildIdFromBody, getJsonBody, toJsonResponse } from "@/lib/api/bot-route";
import { logCommandAudit, requireGuildPermission } from "@/lib/auth/permissions";
import { fetchBotApi } from "@/lib/bot-api";

const ALLOWED_POST_COMMANDS = new Set(["loop", "play", "skip", "stop"]);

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

  const { searchParams } = new URL(request.url);
  const guildId = searchParams.get("guildId");

  if (!guildId || !/^[0-9]+$/.test(guildId)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_GUILD_ID",
          message: "A valid guildId is required.",
        },
      },
      { status: 400 },
    );
  }

  const permission = await requireGuildPermission(guildId, "read_queue");

  if (!permission.ok) {
    return permission.response;
  }

  return toJsonResponse(await fetchBotApi(`/browser/${sessionId}/queue?guildId=${encodeURIComponent(guildId)}`));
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
  const guildId = getGuildIdFromBody(body);

  if (!guildId) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "INVALID_GUILD_ID",
          message: "A valid guildId is required.",
        },
      },
      { status: 400 },
    );
  }

  const permission = await requireGuildPermission(guildId, "control_player");

  if (!permission.ok) {
    return permission.response;
  }

  const response = await fetchBotApi(`/browser/${sessionId}/${command}`, {
    body: JSON.stringify(body),
    method: "POST",
  });

  await logCommandAudit(permission.context.supabase, {
    command: `browser.${command}`,
    guildId,
    status: response.ok ? "success" : "failed",
    userId: permission.context.user.id,
  });

  return toJsonResponse(response);
}
