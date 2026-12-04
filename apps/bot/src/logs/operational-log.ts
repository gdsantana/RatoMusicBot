import { randomUUID } from 'node:crypto';
import { writeSync } from 'node:fs';
import { resolve } from 'node:path';
import { appendLog, startLogRetention, uuidPattern } from '@rato-music/log-files';

export type PlayLogContext = { playRequestId: string; guildId?: string; videoId?: string };
type OperationalLog = Partial<PlayLogContext> & {
  level: 'info' | 'warn' | 'error';
  stage: string;
  code: string;
  message: string;
  strategy?: 'visionos' | 'mweb';
  httpStatus?: number;
};

const playLogs = new WeakMap<object, PlayLogContext>();
const pending = new Set<Promise<void>>();
const logDirectory = resolve(process.env.OPERATIONAL_LOG_DIR || resolve(__dirname, '../../../../.operational-logs'));

export function registerOperationalLogRetention(): void {
  startLogRetention(logDirectory);
}

export function getPlayRequestId(value: unknown): string {
  return typeof value === 'string' && uuidPattern.test(value) ? value : randomUUID();
}

export function setSongLogContext(song: object, context: PlayLogContext): void {
  playLogs.set(song, context);
}

export function getSongLogContext(song: object | null | undefined): PlayLogContext | undefined {
  return song ? playLogs.get(song) : undefined;
}

export function sanitizeLogMessage(value: string): string {
  let message = value.replace(/[\u0000-\u001f\u007f]+/g, ' ');
  for (const secret of [process.env.DISCORD_TOKEN, process.env.BOT_API_TOKEN, process.env.BOT_LOG_DATABASE_URL]) {
    if (secret) message = message.split(secret).join('[removido]');
  }
  return message
    .replace(/(?:https?|postgres(?:ql)?):\/\/[^\s'"<>]+/gi, '[URL removida]')
    .replace(/\b(?:authorization|cookie|set-cookie|password|po[_-]?token|pot|visitor[_-]?data)\s*[:=+]\s*[^\r\n]+/gi, '[credencial removida]')
    .replace(/\bBearer\s+[^\s,;]+/gi, '[credencial removida]')
    .trim().slice(0, 1800) || 'Diagnostic details unavailable';
}

function persist(log: OperationalLog): Promise<void> {
  return appendLog(logDirectory, {
    source: 'bot',
    level: log.level,
    stage: log.stage,
    code: log.code,
    message: log.message,
    play_request_id: log.playRequestId,
    guild_id: log.guildId && /^[0-9]{1,24}$/.test(log.guildId) ? log.guildId : undefined,
    video_id: log.videoId && /^[a-zA-Z0-9_-]{6,32}$/.test(log.videoId) ? log.videoId : undefined,
    strategy: log.strategy,
    http_status: log.httpStatus,
  });
}

function fallback(log: OperationalLog): void {
  try {
    writeSync(2, JSON.stringify({ ...log, source: 'bot', createdAt: new Date().toISOString() }) + '\n');
  } catch {
    // Loss of stderr must not interrupt playback.
  }
}

export function logOperational(entry: OperationalLog): void {
  const log = { ...entry, message: sanitizeLogMessage(entry.message) };
  if (pending.size >= 32) {
    if (log.level !== 'info') fallback(log);
    return;
  }
  const write = persist(log).catch(() => {
    if (log.level !== 'info') fallback(log);
  });
  pending.add(write);
  void write.then(() => pending.delete(write));
}

export async function logFatal(code: string, reason: unknown): Promise<void> {
  const message = reason instanceof Error ? `${reason.name}: ${reason.message}` : 'Unexpected process failure';
  const log: OperationalLog = { level: 'error', stage: 'process', code, message: sanitizeLogMessage(message) };
  const timeout = setTimeout(() => {
    fallback(log);
    process.exit(1);
  }, 1500);
  try {
    await persist(log);
  } catch {
    fallback(log);
  } finally {
    clearTimeout(timeout);
    process.exit(1);
  }
}
