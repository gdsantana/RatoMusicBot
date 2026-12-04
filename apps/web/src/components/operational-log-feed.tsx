"use client";

import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronDownIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const levels = ["error", "warn", "info"] as const;
const sources = ["bot", "web_server", "browser"] as const;
const pageSize = 50;
const retentionMs = 168 * 60 * 60 * 1000;
const overlapMs = 60_000;

type Filters = { level: string; source: string; requestId: string };

type LogRow = {
  id: string;
  created_at: string;
  level: typeof levels[number];
  source: typeof sources[number];
  stage: string;
  code: string;
  message: string;
  play_request_id: string | null;
  guild_id: string | null;
  video_id: string | null;
  strategy: string | null;
  http_status: number | null;
};

function mergeLogs(existing: LogRow[], rows: LogRow[]): LogRow[] {
  const cutoff = Date.now() - retentionMs;
  const result = new Map<string, LogRow>();
  for (const row of [...existing, ...rows]) {
    if (Date.parse(row.created_at) >= cutoff) result.set(row.id, row);
  }
  return [...result.values()].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
}

function matches(row: LogRow, filters: Filters): boolean {
  return (!filters.level || row.level === filters.level)
    && (!filters.source || row.source === filters.source)
    && (!filters.requestId || row.play_request_id === filters.requestId);
}

export function OperationalLogFeed() {
  const t = useTranslations("logs");
  const [level, setLevel] = useState("");
  const [source, setSource] = useState("");
  const [requestId, setRequestId] = useState("");
  const [search, setSearch] = useState("");
  const filters = { level, source, requestId: search };
  const control = "h-11 w-full min-w-0 appearance-none rounded-lg border border-input bg-background ps-3 pe-9 text-base focus-visible:outline-2 focus-visible:outline-ring md:h-10 md:text-sm";
  const chevron = "pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground";

  return (
    <section aria-label={t("title")}>
      <form
        className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[12rem_12rem_minmax(0,26rem)]"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(requestId.trim().toLowerCase());
        }}
      >
        <label className="grid gap-1.5 text-sm">
          {t("level")}
          <span className="relative block">
            <select className={control} value={level} onChange={(event) => setLevel(event.target.value)}>
              <option value="">{t("allLevels")}</option>
              {levels.map((value) => <option key={value} value={value}>{t(`levels.${value}`)}</option>)}
            </select>
            <ChevronDownIcon aria-hidden="true" className={chevron} />
          </span>
        </label>
        <label className="grid gap-1.5 text-sm">
          {t("source")}
          <span className="relative block">
            <select className={control} value={source} onChange={(event) => setSource(event.target.value)}>
              <option value="">{t("allSources")}</option>
              {sources.map((value) => <option key={value} value={value}>{t(`sources.${value}`)}</option>)}
            </select>
            <ChevronDownIcon aria-hidden="true" className={chevron} />
          </span>
        </label>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
          <label className="grid min-w-0 flex-1 gap-1.5 text-sm">
            {t("requestId")}
            <Input
              value={requestId}
              onChange={(event) => {
                setRequestId(event.target.value);
                if (!event.target.value) setSearch("");
              }}
              pattern="[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
              title={t("requestFormat")}
              maxLength={36}
              spellCheck={false}
            />
          </label>
          <Button type="submit" variant="outline">{t("search")}</Button>
        </div>
      </form>
      <LogList key={JSON.stringify(filters)} filters={filters} />
    </section>
  );
}

function LogList({ filters }: { filters: Filters }) {
  const t = useTranslations("logs");
  const format = useFormatter();
  const [rows, setRows] = useState<LogRow[]>([]);
  const [connection, setConnection] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const loadOlder = useRef<() => void>(() => {});
  const lastSync = useRef(Date.now());
  const { level, source, requestId } = filters;

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const abort = new AbortController();
    const activeFilters = { level, source, requestId };
    let cursor: LogRow | undefined;
    let loadingHistory = false;
    let subscribed = false;
    let catchingUp = false;
    let reconciliation = 0;

    async function queryPage(before?: LogRow, since?: string): Promise<LogRow[]> {
      let query = supabase.from("operational_logs").select("*")
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(pageSize);
      if (level) query = query.eq("level", level);
      if (source) query = query.eq("source", source);
      if (requestId) query = query.eq("play_request_id", requestId);
      if (since) query = query.gte("created_at", since);
      if (before) {
        query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
      }
      const { data, error } = await query.abortSignal(abort.signal);
      if (error) throw error;
      return data as LogRow[];
    }

    async function loadPage() {
      if (loadingHistory) return;
      loadingHistory = true;
      setFailed(false);
      setLoading(true);
      try {
        const page = await queryPage(cursor);
        if (abort.signal.aborted) return;
        cursor = page.at(-1) ?? cursor;
        setRows((current) => mergeLogs(current, page));
        setHasMore(page.length === pageSize);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      } finally {
        loadingHistory = false;
        if (!abort.signal.aborted) setLoading(false);
      }
    }

    async function catchUp(generation: number) {
      catchingUp = true;
      const since = new Date(lastSync.current - overlapMs).toISOString();
      const startedAt = Date.now();
      let before: LogRow | undefined;
      try {
        do {
          const page = await queryPage(before, since);
          if (abort.signal.aborted || generation !== reconciliation) return;
          setRows((current) => mergeLogs(current, page));
          before = page.length === pageSize ? page.at(-1) : undefined;
        } while (before);
        lastSync.current = startedAt;
        setConnection("live");
      } catch {
        if (!abort.signal.aborted && generation === reconciliation) setConnection("reconnecting");
      } finally {
        if (generation === reconciliation) catchingUp = false;
      }
    }

    setConnection("connecting");
    loadOlder.current = () => { void loadPage(); };
    void loadPage();

    const subscription = supabase.channel(`operational-logs-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "operational_logs" }, ({ new: record }) => {
        const row = record as LogRow;
        if (!abort.signal.aborted && matches(row, activeFilters)) setRows((current) => mergeLogs(current, [row]));
      })
      .subscribe((status) => {
        if (abort.signal.aborted) return;
        reconciliation += 1;
        subscribed = status === "SUBSCRIBED";
        catchingUp = false;
        if (subscribed) void catchUp(reconciliation);
        else setConnection("reconnecting");
      });

    const timer = setInterval(() => {
      setRows((current) => mergeLogs(current, []));
      if (subscribed && !catchingUp) void catchUp(reconciliation);
    }, 30_000);
    return () => {
      abort.abort();
      clearInterval(timer);
      void supabase.removeChannel(subscription);
    };
  }, [level, source, requestId, retry]);

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-sm">
        <span role="status" className={connection === "live" ? "text-secondary" : "text-muted-foreground"}>
          {t(connection)}
        </span>
        {connection === "reconnecting" && (
          <Button size="sm" variant="outline" onClick={() => setRetry((value) => value + 1)}>{t("retry")}</Button>
        )}
      </div>
      {rows.length > 0 && (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.id} className="grid min-w-0 gap-x-5 gap-y-2 px-4 py-3 text-sm md:grid-cols-[10rem_minmax(0,1fr)]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 md:items-start md:gap-y-2">
                <time className="text-xs tabular-nums text-muted-foreground" dateTime={row.created_at}>
                  {format.dateTime(new Date(row.created_at), { dateStyle: "short", timeStyle: "medium" })}
                </time>
                <span className={row.level === "error" ? "text-destructive-foreground" : row.level === "warn" ? "text-amber-300" : "text-secondary"}>
                  {t(`levels.${row.level}`)}
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <code className="break-all text-xs font-semibold text-primary">{row.code}</code>
                  <span className="text-xs text-muted-foreground">{t(`sources.${row.source}`)} · {row.stage}</span>
                </div>
                <p className="mt-1 break-words">{row.message}</p>
                <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {[
                    [t("requestId"), row.play_request_id],
                    [t("guildId"), row.guild_id],
                    [t("videoId"), row.video_id],
                    [t("strategy"), row.strategy],
                    ["HTTP", row.http_status],
                  ].map(([label, value]) => value && (
                    <div className="flex min-w-0 flex-wrap gap-x-1.5" key={label}>
                      <dt>{label}</dt>
                      <dd className="select-all break-all text-foreground">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </li>
          ))}
        </ul>
      )}
      {loading && <p role="status" className="p-4 text-sm text-muted-foreground">{t("loading")}</p>}
      {!loading && !failed && rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">{t("empty")}</p>}
      {(failed || (!loading && hasMore)) && (
        <div className="flex flex-wrap items-center gap-3 border-t p-4">
          {failed && <p role="alert" className="text-sm text-destructive-foreground">{t("error")}</p>}
          <Button size="sm" variant="outline" onClick={() => loadOlder.current()}>
            {t(failed ? "retry" : "loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}
