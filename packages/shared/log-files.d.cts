export const levels: readonly ['info', 'warn', 'error'];
export const sources: readonly ['bot', 'web_server', 'browser'];
export const retentionMs: number;
export const uuidPattern: RegExp;

export type LogEntry = {
  level: typeof levels[number];
  source: typeof sources[number];
  stage: string;
  code: string;
  message: string;
  play_request_id?: string;
  guild_id?: string;
  video_id?: string;
  strategy?: 'visionos' | 'mweb';
  http_status?: number;
};

export type LogRow = LogEntry & { id: string; created_at: string };
export type LogCursor = Pick<LogRow, 'id' | 'created_at'>;
export type LogFilter = {
  level?: string;
  source?: string;
  requestId?: string;
  since?: string;
  before?: LogCursor;
};
export type LogPage = { rows: LogRow[]; hasMore: boolean; now: number };

export function isLogTimestamp(value: unknown): value is string;
export function isLogFileName(value: unknown): value is string;
export function appendLog(directory: string, entry: LogEntry): Promise<void>;
export function readLogPage(directory: string, filters?: LogFilter, now?: number): Promise<LogPage>;
export function pruneLogFiles(directory: string, now?: number): Promise<void>;
export function startLogRetention(directory: string): void;
