"use client";

import Image from "next/image";
import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type {
  BotApiErrorResponse,
  BotCommandResponse,
  BotGuild,
  BotGuildsResponse,
  BotQueueResponse,
  BotVoiceChannel,
  BotVoiceChannelsResponse,
  LoopMode,
  Song,
} from "@/types/bot-api";
import ratLogo from "../../rato branco enhanced.png";

type DashboardControlPanelProps = {
  displayName: string;
};

type PlaybackState = "idle" | "loading" | "playing" | "paused" | "stopped" | "error";

const loopModes: LoopMode[] = ["off", "song", "queue"];

export function DashboardControlPanel({ displayName }: DashboardControlPanelProps) {
  const t = useTranslations("dashboard.control");
  const [guilds, setGuilds] = useState<BotGuild[]>([]);
  const [channels, setChannels] = useState<BotVoiceChannel[]>([]);
  const [selectedGuildId, setSelectedGuildId] = useState("");
  const [selectedChannelId, setSelectedChannelId] = useState("");
  const [youtubeLink, setYoutubeLink] = useState("");
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [queuedSongs, setQueuedSongs] = useState<Song[]>([]);
  const [loop, setLoop] = useState<LoopMode>("off");
  const [playbackState, setPlaybackState] = useState<PlaybackState>("idle");
  const [statusMessage, setStatusMessage] = useState(t("status.idle"));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedGuild = guilds.find((guild) => guild.id === selectedGuildId) ?? null;
  const selectedChannel = channels.find((channel) => channel.id === selectedChannelId) ?? null;
  const commandBusy = isPending || playbackState === "loading";
  const canControl = Boolean(selectedGuildId && selectedChannelId) && !commandBusy;
  const canUseQueueCommands = Boolean(selectedGuildId) && !commandBusy;
  const thumbnailUrl = getYouTubeThumbnailUrl(currentSong?.url ?? "");

  useEffect(() => {
    let ignore = false;

    async function loadGuilds() {
      try {
        setPlaybackState("loading");
        const data = await fetchJson<BotGuildsResponse>("/api/bot/guilds");
        const availableGuilds = data.data.guilds.filter((guild) => guild.available);

        if (ignore) {
          return;
        }

        setGuilds(availableGuilds);
        setPlaybackState("idle");
        setStatusMessage(availableGuilds.length ? t("status.guildsReady") : t("status.noGuilds"));

        if (availableGuilds.length === 1) {
          setSelectedGuildId(availableGuilds[0].id);
        }
      } catch (error) {
        if (!ignore) {
          setPlaybackState("error");
          setErrorMessage(getErrorMessage(error));
          setStatusMessage(t("status.botOffline"));
        }
      }
    }

    void loadGuilds();

    return () => {
      ignore = true;
    };
  }, [t]);

  useEffect(() => {
    if (!selectedGuildId) {
      setChannels([]);
      setSelectedChannelId("");
      setCurrentSong(null);
      setQueuedSongs([]);
      setLoop("off");
      return;
    }

    let ignore = false;

    async function loadGuildContext() {
      try {
        setErrorMessage(null);
        setStatusMessage(t("status.loadingGuild"));

        const [channelsData, queueData] = await Promise.all([
          fetchJson<BotVoiceChannelsResponse>(`/api/bot/guilds/${selectedGuildId}/channels`),
          fetchJson<BotQueueResponse>(`/api/bot/guilds/${selectedGuildId}/queue`).catch(() => null),
        ]);

        if (ignore) {
          return;
        }

        const usableChannels = channelsData.data.channels.filter((channel) => channel.canConnect && channel.canSpeak);
        setChannels(usableChannels);

        if (usableChannels.length === 1) {
          setSelectedChannelId(usableChannels[0].id);
        } else if (!usableChannels.some((channel) => channel.id === selectedChannelId)) {
          setSelectedChannelId("");
        }

        if (queueData?.ok) {
          syncQueue(queueData);
          setPlaybackState(queueData.data.currentSong ? "playing" : "idle");
          setStatusMessage(queueData.data.currentSong ? t("status.queueLoaded") : t("status.noTrack"));
        } else {
          setCurrentSong(null);
          setQueuedSongs([]);
          setLoop("off");
          setPlaybackState("idle");
          setStatusMessage(t("status.noTrack"));
        }
      } catch (error) {
        if (!ignore) {
          setPlaybackState("error");
          setErrorMessage(getErrorMessage(error));
          setStatusMessage(t("status.loadFailed"));
        }
      }
    }

    void loadGuildContext();

    return () => {
      ignore = true;
    };
  }, [selectedGuildId, selectedChannelId, t]);

  function runCommand(action: () => Promise<void>) {
    setErrorMessage(null);
    setPlaybackState("loading");
    startTransition(() => {
      void action().catch((error) => {
        setPlaybackState("error");
        setErrorMessage(getErrorMessage(error));
        setStatusMessage(t("status.commandFailed"));
      });
    });
  }

  async function refreshQueue(nextState?: PlaybackState) {
    if (!selectedGuildId) {
      return;
    }

    const queueData = await fetchJson<BotQueueResponse>(`/api/bot/guilds/${selectedGuildId}/queue`).catch(() => null);

    if (queueData?.ok) {
      syncQueue(queueData);
      setPlaybackState(nextState ?? (queueData.data.currentSong ? "playing" : "idle"));
    } else {
      setCurrentSong(null);
      setQueuedSongs([]);
      setPlaybackState(nextState ?? "idle");
    }
  }

  function syncQueue(queueData: BotQueueResponse) {
    setCurrentSong(queueData.data.currentSong);
    setQueuedSongs(queueData.data.songs);
    setLoop(queueData.data.loop);
  }

  function handlePlay() {
    runCommand(async () => {
      if (!selectedGuildId || !selectedChannelId || !youtubeLink.trim()) {
        throw new Error(t("errors.missingPlayContext"));
      }

      setStatusMessage(t("status.buffering"));
      await fetchJson<BotCommandResponse>("/api/bot/commands/play", {
        body: JSON.stringify({ guildId: selectedGuildId, link: youtubeLink.trim(), voiceChannelId: selectedChannelId }),
        method: "POST",
      });
      setYoutubeLink("");
      setStatusMessage(t("status.playing"));
      await refreshQueue("playing");
    });
  }

  function handleSimpleCommand(command: "pause" | "resume" | "skip" | "stop", nextState: PlaybackState, message: string) {
    runCommand(async () => {
      if (!selectedGuildId) {
        throw new Error(t("errors.missingGuild"));
      }

      setStatusMessage(message);
      await fetchJson<BotCommandResponse>(`/api/bot/commands/${command}`, {
        body: JSON.stringify({ guildId: selectedGuildId }),
        method: "POST",
      });

      if (command === "stop") {
        setCurrentSong(null);
        setQueuedSongs([]);
      } else {
        await refreshQueue(nextState);
      }

      setPlaybackState(nextState);
    });
  }

  function handleLoopChange(mode: LoopMode) {
    runCommand(async () => {
      if (!selectedGuildId) {
        throw new Error(t("errors.missingGuild"));
      }

      setLoop(mode);
      setStatusMessage(t("status.loopChanged", { mode: getLoopLabel(mode, t) }));
      await fetchJson<BotCommandResponse>("/api/bot/commands/loop", {
        body: JSON.stringify({ guildId: selectedGuildId, mode }),
        method: "POST",
      });
      await refreshQueue(playbackState === "paused" ? "paused" : currentSong ? "playing" : "idle");
    });
  }

  return (
    <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]" aria-label={t("aria")}> 
      <div className="order-1 min-w-0 crt-panel corner-brackets neon-cyan-border p-4 sm:p-6">
        <div className="flex flex-col gap-4 border-b border-[var(--outline-variant)] pb-5 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="font-label cyan-glow-text text-xs uppercase tracking-[0.12em] text-[var(--secondary-container)] sm:tracking-[0.2em]">{t("panelEyebrow")}</p>
            <h2 className="font-display terminal-glow-text mt-3 text-2xl font-extrabold uppercase tracking-[-0.04em] text-[var(--secondary)] sm:text-3xl">{t("panelTitle")}</h2>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-[var(--on-surface-muted)]">{t("panelCopy")}</p>
          </div>
          <StatusPill state={playbackState} label={getStateLabel(playbackState, t)} />
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="font-label text-xs uppercase tracking-[0.12em] text-[var(--primary)] sm:tracking-[0.18em]">{t("guildLabel")}</span>
            <select
              className="mt-2 min-h-12 w-full border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 text-sm text-[var(--on-surface)] outline-none transition-colors focus:border-[var(--secondary-container)] focus:ring-2 focus:ring-[rgba(0,251,251,0.22)]"
              onChange={(event) => setSelectedGuildId(event.target.value)}
              value={selectedGuildId}
            >
              <option value="">{t("guildPlaceholder")}</option>
              {guilds.map((guild) => (
                <option key={guild.id} value={guild.id}>{guild.name}</option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="font-label text-xs uppercase tracking-[0.12em] text-[var(--primary)] sm:tracking-[0.18em]">{t("channelLabel")}</span>
            <select
              className="mt-2 min-h-12 w-full border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 text-sm text-[var(--on-surface)] outline-none transition-colors focus:border-[var(--secondary-container)] focus:ring-2 focus:ring-[rgba(0,251,251,0.22)] disabled:opacity-50"
              disabled={!selectedGuildId || channels.length === 0}
              onChange={(event) => setSelectedChannelId(event.target.value)}
              value={selectedChannelId}
            >
              <option value="">{t("channelPlaceholder")}</option>
              {channels.map((channel) => (
                <option key={channel.id} value={channel.id}>{channel.name}</option>
              ))}
            </select>
          </label>
        </div>

        <form className="mt-6" onSubmit={(event) => { event.preventDefault(); handlePlay(); }}>
          <label className="block" htmlFor="youtube-link">
            <span className="font-label text-xs uppercase tracking-[0.12em] text-[var(--secondary-container)] sm:tracking-[0.18em]">{t("youtubeLabel")}</span>
          </label>
          <div className="mt-2 grid gap-3 md:grid-cols-[minmax(0,1fr)_150px]">
            <div className="flex min-h-12 items-center border border-[var(--secondary-container)] bg-[var(--surface-container-lowest)] shadow-[0_0_14px_rgba(0,251,251,0.14)] focus-within:ring-2 focus-within:ring-[rgba(0,251,251,0.24)]">
              <span className="font-label px-3 text-[var(--secondary-container)]">&gt;</span>
              <input
                className="min-h-12 w-full bg-transparent pr-3 text-sm text-[var(--on-surface)] outline-none placeholder:text-[var(--outline)]"
                id="youtube-link"
                onChange={(event) => setYoutubeLink(event.target.value)}
                placeholder={t("youtubePlaceholder")}
                type="url"
                value={youtubeLink}
              />
            </div>
            <button className="arcade-button min-h-12 px-5 text-sm disabled:opacity-45" disabled={!canControl || !youtubeLink.trim()} type="submit">
              {isPending ? t("buttons.loading") : t("buttons.play")}
            </button>
          </div>
        </form>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label={t("playbackControls")}> 
          <ControlButton disabled={!canControl || !youtubeLink.trim()} label={t("buttons.play")} icon="▶" onClick={handlePlay} />
          <ControlButton disabled={!canUseQueueCommands || !currentSong} label={t("buttons.pause")} icon="⏸" onClick={() => handleSimpleCommand("pause", "paused", t("status.pausing"))} secondary />
          <ControlButton disabled={!canUseQueueCommands || !currentSong} label={t("buttons.stop")} icon="⏹" onClick={() => handleSimpleCommand("stop", "stopped", t("status.stopping"))} />
          <ControlButton disabled={!canUseQueueCommands || !currentSong} label={t("buttons.skip")} icon="⏭" onClick={() => handleSimpleCommand("skip", "playing", t("status.skipping"))} secondary />
        </div>

        <div className="mt-6 border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-label text-xs uppercase tracking-[0.12em] text-[var(--primary)] sm:tracking-[0.18em]">{t("loopTitle")}</p>
              <p className="mt-1 text-sm text-[var(--on-surface-muted)]">{t("loopCopy")}</p>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:min-w-72" role="radiogroup" aria-label={t("loopTitle")}> 
              {loopModes.map((mode) => (
                <button
                  aria-checked={loop === mode}
                  className={`font-label min-h-11 min-w-0 border px-2 text-[0.62rem] uppercase tracking-[0.08em] transition-colors sm:px-3 sm:text-[0.68rem] sm:tracking-[0.12em] ${loop === mode ? "border-[var(--secondary-container)] bg-[var(--secondary-soft)] text-[var(--secondary-container)] shadow-[0_0_12px_rgba(0,251,251,0.28)]" : "border-[var(--outline-variant)] bg-[var(--surface-container-low)] text-[var(--on-surface-muted)] hover:border-[var(--primary-container)] hover:text-[var(--primary)]"}`}
                  disabled={!canUseQueueCommands}
                  key={mode}
                  onClick={() => handleLoopChange(mode)}
                  role="radio"
                  type="button"
                >
                  {getLoopLabel(mode, t)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div aria-live="polite" className="mt-5 border-l-2 border-[var(--secondary-container)] bg-[var(--surface-container-lowest)] px-4 py-3 text-sm text-[var(--on-surface-muted)]">
          <span className="font-label text-[var(--secondary-container)]">$</span> {errorMessage ?? statusMessage}
        </div>
      </div>

      <aside className="order-2 min-w-0 crt-panel corner-brackets neon-purple-border p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-[rgba(188,19,254,0.32)] pb-4">
          <div>
            <p className="font-label text-xs uppercase tracking-[0.12em] text-[var(--secondary-container)] sm:tracking-[0.18em]">{t("nowPlaying")}</p>
            <p className="mt-1 text-xs text-[var(--on-surface-muted)]">{selectedGuild?.name ?? t("noGuild")}</p>
          </div>
          <Equalizer active={playbackState === "playing" && Boolean(currentSong)} />
        </div>

        <div className="mt-5">
          <div className="relative aspect-video w-full overflow-hidden border border-[var(--outline)] bg-[var(--surface-container-lowest)] shadow-[0_0_18px_rgba(188,19,254,0.18)]">
            {thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt={currentSong ? t("thumbnailAlt", { title: currentSong.title }) : ""} className="h-full w-full object-cover" src={thumbnailUrl} />
            ) : (
              <Image alt="" className="object-cover object-[50%_58%] opacity-70 mix-blend-screen" fill sizes="380px" src={ratLogo} />
            )}
          </div>

          <h3 className="font-display mt-5 line-clamp-2 text-2xl font-extrabold uppercase tracking-[-0.04em] text-[var(--secondary)]">
            {currentSong?.title ?? t("emptyTitle")}
          </h3>
          <p className="mt-3 text-sm leading-7 text-[var(--on-surface-muted)]">{currentSong ? t("requestedBy", { user: currentSong.requester }) : t("emptyCopy")}</p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <SignalStat label="SOURCE" value={currentSong ? "YOUTUBE" : "WAIT"} />
            <SignalStat label="STATUS" value={getStateLabel(playbackState, t)} />
            <SignalStat label="DURATION" value={currentSong?.duration ?? "--:--"} />
            <SignalStat label="LOOP" value={getLoopLabel(loop, t)} />
          </div>

          <div className="mt-6">
            <div className="h-1.5 bg-[var(--surface-container-highest)]">
              <div className={`h-full bg-[var(--secondary-container)] shadow-[0_0_12px_rgba(0,251,251,0.72)] ${currentSong ? "w-2/3" : "w-0"}`} />
            </div>
            <div className="font-label mt-3 flex min-w-0 justify-between gap-3 text-[0.68rem] tabular-nums text-[var(--outline)]">
              <span className="min-w-0 truncate">{selectedChannel?.name ?? t("noChannel")}</span>
              <span className="shrink-0">{t("queueCount", { count: queuedSongs.length })}</span>
            </div>
          </div>

          {playbackState === "paused" && currentSong ? (
            <button className="arcade-button arcade-button-secondary mt-6 min-h-12 w-full px-5 text-sm" disabled={!canUseQueueCommands} onClick={() => handleSimpleCommand("resume", "playing", t("status.resuming"))} type="button">
              {t("buttons.resume")}
            </button>
          ) : null}
        </div>
      </aside>
    </section>
  );
}

function ControlButton({ disabled, icon, label, onClick, secondary = false }: { disabled: boolean; icon: string; label: string; onClick: () => void; secondary?: boolean }) {
  return (
    <button className={`arcade-button min-h-14 px-4 text-sm disabled:opacity-45 ${secondary ? "arcade-button-secondary" : ""}`} disabled={disabled} onClick={onClick} type="button">
      <span aria-hidden="true" className="mr-2">{icon}</span>
      {label}
    </button>
  );
}

function StatusPill({ label, state }: { label: string; state: PlaybackState }) {
  const stateClass = state === "error" ? "border-[rgba(255,180,171,0.55)] text-[var(--danger)]" : state === "playing" ? "border-[rgba(52,211,153,0.55)] text-emerald-100" : "border-[var(--secondary-container)] text-[var(--secondary-container)]";

  return (
    <div className={`font-label inline-flex w-fit items-center gap-2 border bg-[var(--surface-container-lowest)] px-3 py-2 text-xs uppercase tracking-[0.1em] sm:tracking-[0.16em] ${stateClass}`}>
      <span className="h-2 w-2 bg-current shadow-[0_0_12px_currentColor]" />
      {label}
    </div>
  );
}

function Equalizer({ active }: { active: boolean }) {
  return (
    <div className="flex h-8 items-end gap-1" aria-hidden="true">
      {[40, 72, 52, 88, 62].map((height, index) => (
        <span
          className={`w-1.5 bg-[var(--secondary-container)] shadow-[0_0_10px_rgba(0,251,251,0.42)] ${active ? "animate-pulse" : "opacity-35"}`}
          key={`${height}-${index}`}
          style={{ height: `${active ? height : 28}%` }}
        />
      ))}
    </div>
  );
}

function SignalStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] p-3">
      <p className="font-label text-[0.62rem] uppercase tracking-[0.1em] text-[var(--outline)] sm:tracking-[0.16em]">{label}</p>
      <p className="font-label mt-2 truncate text-xs uppercase tracking-[0.12em] text-[var(--secondary-container)]">{value}</p>
    </div>
  );
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  const data = (await response.json().catch(() => null)) as T | BotApiErrorResponse | null;

  if (!response.ok || !data || (typeof data === "object" && "ok" in data && data.ok === false)) {
    throw new Error(getApiErrorMessage(data as BotApiErrorResponse | null, response.status));
  }

  return data as T;
}

function getApiErrorMessage(data: BotApiErrorResponse | null, status: number) {
  return data?.message ?? data?.error?.message ?? data?.error?.code ?? `Bot API returned HTTP ${status}`;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown dashboard error";
}

function getYouTubeThumbnailUrl(url: string) {
  const videoId = getYouTubeVideoId(url);

  return videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null;
}

function getYouTubeVideoId(url: string) {
  try {
    const parsedUrl = new URL(url);

    if (parsedUrl.hostname === "youtu.be") {
      return parsedUrl.pathname.split("/").filter(Boolean)[0] ?? null;
    }

    if (parsedUrl.pathname === "/watch") {
      return parsedUrl.searchParams.get("v");
    }

    const [, videoId] = parsedUrl.pathname.match(/^\/(?:shorts|embed)\/([^/?#]+)/) || [];
    return videoId || null;
  } catch {
    return null;
  }
}

function getLoopLabel(mode: LoopMode, t: ReturnType<typeof useTranslations<"dashboard.control">>) {
  return t(`loop.${mode}`);
}

function getStateLabel(state: PlaybackState, t: ReturnType<typeof useTranslations<"dashboard.control">>) {
  return t(`state.${state}`);
}
