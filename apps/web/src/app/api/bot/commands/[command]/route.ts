import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getGuildIdFromBody, getJsonBody, toJsonResponse } from "@/lib/api/bot-route";
import { logCommandAudit, requireGuildPermission } from "@/lib/auth/permissions";
import { fetchBotApi } from "@/lib/bot-api";
import { fetchPlaybackCommand } from "@/lib/operational-logs.server";

const ALLOWED_COMMANDS = new Set(["loop", "pause", "play", "prefetch", "queue-move", "queue-play-now", "queue-remove", "resume", "skip", "stop", "mixer-start", "mixer-add", "mixer-remove", "mixer-volume", "mixer-mute", "mixer-pause", "mixer-resume", "mixer-stop"]);

type RouteContext = {
  params: Promise<{
    command: string;
  }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { command } = await context.params;

  if (!ALLOWED_COMMANDS.has(command)) {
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

  const response = command === "play"
    ? await fetchPlaybackCommand("/commands/play", body, { playRequestId: randomUUID(), guildId, signal: request.signal })
    : await fetchBotApi(`/commands/${command}`, { body: JSON.stringify(body), method: "POST" });

  // Prefetching does not change playback.
  if (command !== "prefetch") logCommandAudit(permission.context.supabase, {
    command,
    guildId,
    status: response.ok ? "success" : "failed",
    userId: permission.context.user.id,
  });

  return command === "play" ? response : toJsonResponse(response);
}
