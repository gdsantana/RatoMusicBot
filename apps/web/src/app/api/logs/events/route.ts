import { watch, type FSWatcher } from "node:fs";
import { mkdir } from "node:fs/promises";
import { isLogFileName } from "@rato-music/log-files";
import { requireOperationalLogsAccess } from "@/lib/auth/permissions";
import { getOperationalLogDirectory } from "@/lib/operational-log-directory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const access = await requireOperationalLogsAccess();
  if (!access.ok) return access.response;
  const directory = getOperationalLogDirectory();
  let watcher: FSWatcher;
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    watcher = watch(directory, { persistent: false });
  } catch {
    return Response.json({ ok: false, error: { code: "LOG_STORAGE_UNAVAILABLE" } }, { status: 503 });
  }

  const encoder = new TextEncoder();
  let cleanup: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let changed: ReturnType<typeof setTimeout> | undefined;
      let closed = false;

      function send(frame: string) {
        if (!closed && (controller.desiredSize ?? 0) > 0) controller.enqueue(encoder.encode(frame));
      }

      const heartbeat = setInterval(() => send(": heartbeat\n\n"), 15_000);
      // Reconnect periodically so authentication and operator access are checked again.
      const expiry = setTimeout(() => finish(), 60_000);
      function finish(closeStream = true) {
        if (closed) return;
        closed = true;
        watcher.close();
        clearInterval(heartbeat);
        clearTimeout(changed);
        clearTimeout(expiry);
        request.signal.removeEventListener("abort", finishOnAbort);
        if (closeStream) controller.close();
      }
      const finishOnAbort = () => finish();
      cleanup = () => finish(false);

      watcher.on("change", (_event, filename) => {
        if (changed || (filename && !isLogFileName(filename))) return;
        changed = setTimeout(() => {
          changed = undefined;
          send("event: changed\ndata: {}\n\n");
        }, 150);
      });
      watcher.on("error", () => finish());
      request.signal.addEventListener("abort", finishOnAbort, { once: true });
      if (request.signal.aborted) finish();
      else send(": connected\n\n");
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
