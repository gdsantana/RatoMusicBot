import { isLogTimestamp, levels, readLogPage, sources, uuidPattern } from "@rato-music/log-files";
import { requireOperationalLogsAccess } from "@/lib/auth/permissions";
import { getOperationalLogDirectory } from "@/lib/operational-log-directory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireOperationalLogsAccess();
  if (!access.ok) return access.response;

  const params = new URL(request.url).searchParams;
  const level = params.get("level");
  const source = params.get("source");
  const requestId = params.get("requestId");
  const since = params.get("since");
  const beforeTime = params.get("beforeTime");
  const beforeId = params.get("beforeId");

  if ((level !== null && !levels.some((valid) => valid === level))
    || (source !== null && !sources.some((valid) => valid === source))
    || (requestId !== null && !uuidPattern.test(requestId))
    || (since !== null && !isLogTimestamp(since))
    || ((beforeTime !== null || beforeId !== null)
      && !(isLogTimestamp(beforeTime) && beforeId && uuidPattern.test(beforeId)))) {
    return Response.json({ ok: false, error: { code: "INVALID_LOG_QUERY" } }, { status: 400 });
  }

  try {
    const page = await readLogPage(getOperationalLogDirectory(), {
      level: level ?? undefined,
      source: source ?? undefined,
      requestId: requestId?.toLowerCase(),
      since: since ?? undefined,
      before: beforeTime && beforeId ? { created_at: beforeTime, id: beforeId.toLowerCase() } : undefined,
    });
    return Response.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ ok: false, error: { code: "LOG_STORAGE_UNAVAILABLE" } }, { status: 503 });
  }
}
