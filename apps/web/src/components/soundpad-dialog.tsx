"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AudioLinesIcon, ChevronLeftIcon, ChevronRightIcon, PencilIcon, PlayIcon, PlusIcon, SearchIcon, Volume2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { describeError, SoundpadSoundForm, type SoundpadTranslations } from "@/components/soundpad-sound-form";
import { ApiError, fetchJson } from "@/lib/fetch-json";
import { SOUNDS_PER_PAGE, usePlayerShortcuts, useSoundpadShortcuts } from "@/lib/shortcuts";
import { COOLDOWN_MS } from "@/lib/soundpad/cooldown";
import type { SoundpadCatalogResponse, SoundpadSound, SoundpadState } from "@/types/soundpad";

const VOLUME_INTERVAL_MS = 80;

type Catalog = SoundpadCatalogResponse["data"];

/** Sounds rarely change, so each guild's catalog is kept until the page reloads or a sound is changed here. */
const catalogs = new Map<string, Catalog>();

type SoundpadDialogProps = {
  botInVoice: boolean;
  /** Selected in the dashboard. The bot joins it to play a sound, unless it is already in a channel. */
  channel?: { id: string; name: string };
  /** Where the panel is docked: a positioned element covering the area above the player. */
  container: HTMLElement | null;
  guildId: string;
  soundpad: SoundpadState | null;
};

export function SoundpadDialog({ botInVoice, channel, container, guildId, soundpad }: SoundpadDialogProps) {
  const t = useTranslations("dashboard.control.soundpad");
  const [open, setOpen] = useState(false);
  const [locked, setLocked] = useState(false);

  usePlayerShortcuts(({ type }) => {
    if (type !== "soundpad") return false;
    if (!locked) setOpen(!open);
    return true;
  });

  return (
    // Not modal, so the player stays usable while the soundpad is open.
    <Dialog modal={false} open={open} onOpenChange={(next) => { if (!locked) setOpen(next); }}>
      {/* Sits in the corner where the panel opens. */}
      <DialogTrigger asChild>
        <Button aria-keyshortcuts="S" title={`${t("open")} (S)`} variant="outline" size="sm" className="absolute bottom-0 left-0 z-10 bg-card text-xs shadow-lg data-[state=open]:invisible dark:bg-card dark:hover:bg-muted">
          <AudioLinesIcon aria-hidden="true" />{t("open")}
        </Button>
      </DialogTrigger>
      <DialogContent
        closeLabel={t("close")}
        container={container}
        className="absolute top-auto bottom-2 left-2 flex h-[min(36rem,calc(100%-1rem))] max-w-md origin-bottom-left translate-x-0 translate-y-0 flex-col gap-3 overflow-y-auto border font-mono shadow-2xl lg:bottom-3 lg:left-4"
        // The panel gets the focus instead of the search, where the letters of the shortcuts would be typed.
        onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}
        onInteractOutside={(event) => event.preventDefault()}
        // Escape pressed elsewhere on the page is not meant for the soundpad.
        onEscapeKeyDown={(event) => { if (!(event.target as Element).closest("[data-slot=dialog-content]")) event.preventDefault(); }}
      >
        <div className="pr-10">
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="text-xs">{t("description")}</DialogDescription>
        </div>
        <SoundpadPanel botInVoice={botInVoice} channel={channel} guildId={guildId} soundpad={soundpad} onBusyChange={setLocked} t={t} />
      </DialogContent>
    </Dialog>
  );
}

function SoundpadPanel({ botInVoice, channel, guildId, soundpad, onBusyChange, t }: Omit<SoundpadDialogProps, "container"> & { onBusyChange: (busy: boolean) => void; t: SoundpadTranslations }) {
  const url = `/api/bot/guilds/${encodeURIComponent(guildId)}/soundpad`;
  const [catalog, setCatalog] = useState<Catalog | null>(() => catalogs.get(guildId) ?? null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState("");
  const [joining, setJoining] = useState(false);
  const [editing, setEditing] = useState<SoundpadSound | "new" | null>(null);
  const lastPlay = useRef(0);

  const load = useCallback(async () => {
    setLoadError("");
    catalogs.delete(guildId);
    try {
      const { data } = await fetchJson<SoundpadCatalogResponse>(url);
      // An incomplete list is not kept, so reopening the soundpad tries again.
      if (!data.customUnavailable) catalogs.set(guildId, data);
      setCatalog(data);
    } catch (reason) {
      setLoadError(describeError(reason, t));
    }
  }, [guildId, t, url]);

  useEffect(() => { if (!catalogs.has(guildId)) void load(); }, [guildId, load]);

  async function play(sound: SoundpadSound) {
    // The server enforces the cooldown; this only spares a double click from an error message.
    if (Date.now() - lastPlay.current < COOLDOWN_MS) return;
    lastPlay.current = Date.now();
    setError("");
    setNotice("");
    setJoining(!botInVoice);
    try {
      await fetchJson(`${url}/play`, { method: "POST", body: JSON.stringify({ soundId: sound.id, voiceChannelId: channel?.id }) });
    } catch (reason) {
      setError(describeError(reason, t));
      // Someone else removed it since the catalog was loaded.
      if (reason instanceof ApiError && reason.code === "SOUND_NOT_FOUND") void load();
    } finally {
      setJoining(false);
    }
  }

  async function changeVolume(volume: number) {
    setError("");
    try {
      await fetchJson(`${url}/volume`, { method: "POST", body: JSON.stringify({ volume }) });
      return true;
    } catch (reason) {
      setError(describeError(reason, t));
      return false;
    }
  }

  if (loadError) {
    return (
      <div role="alert" className="space-y-3 py-6 text-center text-sm">
        <p>{loadError}</p>
        <Button variant="outline" onClick={() => void load()}>{t("retry")}</Button>
      </div>
    );
  }
  if (!catalog) {
    return (
      <div role="status" aria-label={t("loading")} className="grid grid-cols-2 gap-2">
        {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-16" />)}
      </div>
    );
  }

  const sounds = catalog.sounds.map((sound) => ({ ...sound, ...describeSound(sound, t) }));
  const categories = [...new Set(sounds.map((sound) => sound.label))].sort((a, b) => a.localeCompare(b));
  // A category disappears when its last sound does.
  const activeCategory = categories.includes(category) ? category : "";
  const needle = normalize(search);
  const visible = sounds.filter((sound) => (!activeCategory || sound.label === activeCategory) && normalize(`${sound.title} ${sound.label}`).includes(needle));
  const activeIds = new Set(soundpad?.activeEffects.map((effect) => effect.soundId));
  const activeTitles = sounds.filter((sound) => activeIds.has(sound.id)).map((sound) => sound.title);
  const blocked = !catalog.permissions.canPlay ? t("blocked.permission") : botInVoice || channel ? "" : t("blocked.channel");

  if (editing) {
    return (
      <SoundpadSoundForm
        categories={[...new Set(catalog.sounds.filter((sound) => sound.source === "custom").map((sound) => sound.category))]}
        onBusyChange={onBusyChange}
        onCancel={() => { setEditing(null); if (!catalogs.has(guildId)) void load(); }}
        onDone={(message) => { setEditing(null); setNotice(message); void load(); }}
        onFailed={() => catalogs.delete(guildId)}
        sound={editing === "new" ? undefined : editing}
        t={t}
        url={`${url}/sounds`}
      />
    );
  }

  return (
    <>
      <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center border border-border bg-background focus-within:ring-1 focus-within:ring-ring">
          <SearchIcon aria-hidden="true" className="ml-3 size-4 shrink-0 text-muted-foreground" />
          <Input type="search" className="min-w-0 flex-1 border-0 bg-transparent px-2 text-xs shadow-none focus-visible:ring-0 dark:bg-transparent" aria-label={t("search")} placeholder={t("search")} value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} />
        </div>
        <VolumeSlider disabled={!catalog.permissions.canPlay || !botInVoice} volume={soundpad?.volume ?? 100} onCommit={changeVolume} t={t} />
      </div>

      <div role="group" aria-label={t("category")} className="flex shrink-0 gap-1.5 overflow-x-auto pb-1">
        {["", ...categories].map((label) => (
          <button key={label} type="button" aria-pressed={activeCategory === label} onClick={() => { setCategory(label); setPage(0); }} className="min-h-8 shrink-0 border px-2.5 text-[11px] text-muted-foreground hover:border-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none aria-pressed:border-secondary aria-pressed:text-secondary">
            {label || t("allCategories")}
          </button>
        ))}
      </div>

      {blocked && <p className="shrink-0 border-l-2 border-warning bg-muted/40 px-3 py-2 text-xs">{blocked}</p>}
      {!blocked && channel && (joining || !botInVoice) && <p role="status" className="shrink-0 border-l-2 border-secondary bg-muted/40 px-3 py-2 text-xs [overflow-wrap:anywhere]">{t(joining ? "joining" : "willJoin", { channel: channel.name })}</p>}
      {catalog.customUnavailable && <p className="shrink-0 border-l-2 border-warning bg-muted/40 px-3 py-2 text-xs">{t("customUnavailable")}</p>}
      {error && <p role="alert" className="shrink-0 text-xs text-red-300">{error}</p>}

      <SoundList
        activeIds={activeIds}
        disabled={Boolean(blocked) || joining}
        onEdit={(sound) => { setError(""); setNotice(""); setEditing(sound); }}
        onPageChange={setPage}
        onPlay={(sound) => void play(sound)}
        page={page}
        sounds={visible}
        t={t}
      />
      <div className="flex shrink-0 items-center justify-between gap-3">
        <p role="status" className="min-w-0 text-xs text-secondary [overflow-wrap:anywhere]">{notice}</p>
        <Button variant="outline" disabled={catalog.customUnavailable} onClick={() => { setError(""); setNotice(""); setEditing("new"); }}><PlusIcon aria-hidden="true" />{t("add")}</Button>
      </div>
      <p role="status" className="sr-only">{activeTitles.length > 0 && t("nowPlaying", { names: activeTitles.join(", ") })}</p>
    </>
  );
}

type ListedSound = SoundpadSound & { label: string; title: string };

function SoundList({ activeIds, disabled, onEdit, onPageChange, onPlay, page, sounds, t }: { activeIds: Set<string>; disabled: boolean; onEdit: (sound: SoundpadSound) => void; onPageChange: (page: number) => void; onPlay: (sound: SoundpadSound) => void; page: number; sounds: ListedSound[]; t: SoundpadTranslations }) {
  const list = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(sounds.length / SOUNDS_PER_PAGE));
  // Removing sounds may leave fewer pages.
  const current = Math.min(page, pages - 1);
  const shown = sounds.slice(current * SOUNDS_PER_PAGE, (current + 1) * SOUNDS_PER_PAGE);

  function turnPage(step: number) {
    // The focused sound leaves the page, and Escape only closes the soundpad from inside it.
    if (list.current?.contains(document.activeElement)) list.current.focus();
    list.current?.scrollTo({ top: 0 });
    onPageChange((current + step + pages) % pages);
  }

  useSoundpadShortcuts((shortcut) => {
    if (shortcut.type === "page") turnPage(shortcut.step);
    else if (!disabled && shown[shortcut.index]) onPlay(shown[shortcut.index]);
  });

  return (
    <>
      <div ref={list} tabIndex={-1} className="min-h-36 flex-1 overflow-y-auto overscroll-contain outline-none">
        {sounds.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">{t("noResults")}</p>}
        <ul className="grid grid-cols-2 gap-2 p-0.5">
          {shown.map((sound, index) => {
            const active = activeIds.has(sound.id);
            return (
              <li key={sound.id} className="relative min-w-0">
                <button type="button" disabled={disabled} data-active={active || undefined} aria-keyshortcuts={`Control+${index + 1}`} aria-label={t("play", { name: sound.title })} title={`${sound.title} (Ctrl + ${index + 1})`} onClick={() => onPlay(sound)} className={`group/sound flex h-14 w-full min-w-0 items-center gap-2.5 border bg-card px-3 ${sound.editable ? "pr-11" : ""} text-left transition-[scale,border-color,background-color] duration-150 ease-out hover:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 data-active:border-secondary data-active:bg-secondary/10`}>
                  <span className="grid shrink-0 justify-items-center gap-1">
                    {active
                      ? <AudioLinesIcon aria-hidden="true" className="size-4 text-secondary motion-safe:animate-pulse" />
                      : <PlayIcon aria-hidden="true" className="size-4 text-muted-foreground group-hover/sound:text-primary" />}
                    <Kbd aria-hidden="true" className="h-4 min-w-4 px-1 pointer-coarse:hidden">{index + 1}</Kbd>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{sound.title}</span>
                    <span className="block truncate text-[10px] text-muted-foreground">{active ? t("playing") : t("seconds", { value: sound.durationMs / 1000 })} · {sound.label}</span>
                  </span>
                </button>
                {sound.editable && (
                  <button type="button" aria-label={t("edit", { name: sound.title })} title={t("edit", { name: sound.title })} onClick={() => onEdit(sound)} className="absolute inset-y-px right-px grid w-10 place-items-center text-muted-foreground hover:text-secondary focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none">
                    <PencilIcon aria-hidden="true" className="size-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {pages > 1 && (
        <nav aria-label={t("pages.label")} className="flex shrink-0 items-center justify-between gap-2">
          <Button variant="ghost" size="icon-sm" aria-keyshortcuts="Control+," aria-label={t("pages.previous")} title={`${t("pages.previous")} (Ctrl + ,)`} onClick={() => turnPage(-1)}><ChevronLeftIcon aria-hidden="true" /></Button>
          <p role="status" className="text-xs text-muted-foreground tabular-nums">{t("pages.current", { page: current + 1, total: pages })}</p>
          <Button variant="ghost" size="icon-sm" aria-keyshortcuts="Control+." aria-label={t("pages.next")} title={`${t("pages.next")} (Ctrl + .)`} onClick={() => turnPage(1)}><ChevronRightIcon aria-hidden="true" /></Button>
        </nav>
      )}
    </>
  );
}

function VolumeSlider({ disabled, volume, onCommit, t }: { disabled: boolean; volume: number; onCommit: (volume: number) => Promise<boolean>; t: SoundpadTranslations }) {
  const [draft, setDraft] = useState<number | null>(null);
  const pending = useRef<number | null>(null);
  const sending = useRef(false);
  const live = useRef(volume);
  live.current = volume;
  const value = draft ?? volume;

  // The first value goes out immediately. Later ones replace each other until the next interval,
  // always ending on the latest, even if the dialog closes meanwhile.
  async function flush() {
    if (sending.current) return;
    sending.current = true;
    let before = live.current;
    while (pending.current !== null) {
      const next = pending.current;
      pending.current = null;
      before = live.current;
      if (!await onCommit(next) && pending.current === null) setDraft(null);
      await new Promise((resolve) => setTimeout(resolve, VOLUME_INTERVAL_MS));
    }
    sending.current = false;
    // Updates that arrived during the last request were not applied, and may include another user's change.
    if (live.current !== before) setDraft(null);
  }

  // The live state arrived: stop overriding it, unless the user is still changing the volume.
  useEffect(() => { if (!sending.current) setDraft(null); }, [volume]);

  function change(next: number) {
    setDraft(next);
    pending.current = next;
    void flush();
  }

  return (
    <label className="flex shrink-0 items-center gap-2 text-secondary">
      <Volume2Icon aria-hidden="true" className="size-4" />
      <input type="range" min="0" max="100" className="mixer-range min-w-0 flex-1 sm:w-32" style={{ background: `linear-gradient(to right, var(--secondary) ${value}%, #35313a ${value}%)` }} aria-label={t("volume")} value={value} disabled={disabled} onChange={(event) => change(Number(event.target.value))} />
      <span className="w-9 text-right text-[10px] tabular-nums text-muted-foreground">{value}%</span>
    </label>
  );
}

/** Built-in sounds are translated by ID; custom ones keep the text their author typed. */
function describeSound(sound: SoundpadSound, t: SoundpadTranslations): { label: string; title: string } {
  if (sound.source === "custom") return { label: sound.category, title: sound.name };
  const translate = (key: string, fallback: string) => t.has(key as never) ? t(key as never) : fallback;
  return { label: translate(`categories.${sound.category}`, sound.category), title: translate(`defaults.${sound.id}`, sound.name) };
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}
