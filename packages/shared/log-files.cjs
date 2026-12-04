const { randomUUID } = require('node:crypto');
const { appendFile, mkdir, readFile, readdir, rename, rm, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

const levels = ['info', 'warn', 'error'];
const sources = ['bot', 'web_server', 'browser'];
const retentionMs = 168 * 60 * 60 * 1000;
const logPageSize = 50;
const journalName = /^(bot|web)-(\d{4}-\d{2}-\d{2})\.jsonl$/;
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function isLogTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const time = new Date(value);
  return !Number.isNaN(time.getTime()) && time.toISOString() === value;
}

function isLogFileName(value) {
  return typeof value === 'string' && journalName.test(value);
}

let writes = Promise.resolve();

function appendLog(directory, entry) {
  const write = writes.then(async () => {
    const created_at = new Date().toISOString();
    const owner = entry.source === 'bot' ? 'bot' : 'web';
    const file = join(directory, `${owner}-${created_at.slice(0, 10)}.jsonl`);
    const line = JSON.stringify({ ...entry, id: randomUUID(), created_at });
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await appendFile(file, line + '\n', { mode: 0o600 });
  });
  writes = write.catch(() => {});
  return write;
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });

  return entries.flatMap((entry) => {
    const name = journalName.exec(entry.name);
    return entry.isFile() && name ? [{ path: join(directory, entry.name), owner: name[1], day: name[2] }] : [];
  });
}

async function readRows(file) {
  const contents = await readFile(file.path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });

  // The writer ends each committed record with a newline.
  const lines = contents.split('\n');
  lines.pop();
  return lines.flatMap((line) => {
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      return [];
    }
    return row && isLogTimestamp(row.created_at) && row.created_at.startsWith(file.day)
      && typeof row.id === 'string' && uuidPattern.test(row.id)
      && levels.includes(row.level) && sources.includes(row.source)
      && typeof row.code === 'string' && typeof row.message === 'string' && typeof row.stage === 'string'
      ? [row] : [];
  });
}

async function readLogPage(directory, { level, source, requestId, since, before } = {}, now = Date.now()) {
  const cutoff = new Date(now - retentionMs).toISOString();
  const from = since && since > cutoff ? since : cutoff;
  const until = before?.created_at ?? new Date(now).toISOString();
  const files = (await listFiles(directory)).filter((file) =>
    file.day >= from.slice(0, 10) && file.day <= until.slice(0, 10)
    && (!source || file.owner === (source === 'bot' ? 'bot' : 'web'))
  );

  const rows = [];
  for (const day of [...new Set(files.map((file) => file.day))].sort().reverse()) {
    // shortcut: scan the daily files, index by timestamp if a day no longer fits comfortably in memory.
    const dayRows = (await Promise.all(files.filter((file) => file.day === day).map(readRows))).flat();
    const matches = dayRows.filter((row) =>
      row.created_at >= from && row.created_at <= until
      && (!before || row.created_at < until || row.id < before.id)
      && (!level || row.level === level) && (!source || row.source === source)
      && (!requestId || row.play_request_id === requestId)
    ).sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    rows.push(...matches.slice(0, logPageSize + 1 - rows.length));
    if (rows.length > logPageSize) break;
  }

  return { rows: rows.slice(0, logPageSize), hasMore: rows.length > logPageSize, now };
}

async function pruneLogFiles(directory, now = Date.now()) {
  const cutoff = new Date(now - retentionMs).toISOString();
  const cutoffDay = cutoff.slice(0, 10);
  for (const file of await listFiles(directory)) {
    if (file.day < cutoffDay) {
      await rm(file.path, { force: true });
    } else if (file.day === cutoffDay) {
      const rows = await readRows(file);
      const recent = rows.filter((row) => row.created_at >= cutoff);
      if (recent.length === rows.length) continue;
      if (recent.length === 0) {
        await rm(file.path, { force: true });
        continue;
      }

      // The cutoff day is closed to new writes. Readers see either complete version.
      const temporary = `${file.path}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, recent.map((row) => JSON.stringify(row)).join('\n') + '\n', { mode: 0o600 });
        await rename(temporary, file.path);
      } finally {
        await rm(temporary, { force: true });
      }
    }
  }
  const names = await readdir(directory).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  // A process interrupted during compaction can leave a temporary file behind.
  for (const name of names) {
    const match = /^(?:bot|web)-(\d{4}-\d{2}-\d{2})\.jsonl\.[0-9a-f-]{36}\.tmp$/.exec(name);
    if (match && match[1] < cutoffDay) await rm(join(directory, name), { force: true });
  }
}

function startLogRetention(directory) {
  let running = false;
  const prune = async () => {
    if (running) return;
    running = true;
    try {
      await pruneLogFiles(directory);
    } catch (error) {
      console.warn('[Operational log retention failed]', error.code ?? 'unknown');
    } finally {
      running = false;
    }
  };
  void prune();
  setInterval(prune, 60_000).unref();
}

module.exports = {
  levels, sources, retentionMs, uuidPattern, isLogTimestamp, isLogFileName,
  appendLog, readLogPage, pruneLogFiles, startLogRetention,
};
