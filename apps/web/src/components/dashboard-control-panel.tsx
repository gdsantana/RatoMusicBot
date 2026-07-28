"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { PlaylistExplorer } from "@/components/playlists/playlist-explorer";
import type {
  BotApiErrorResponse,
  BotBrowserPlayResponse,
  BotBrowserQueue,
  BotBrowserQueueActionResponse,
  BotBrowserQueueResponse,
  BotCommandResponse,
  BotGuild,
  BotGuildsResponse,
  BotPlaybackSnapshotEvent,
  BotQueueActionResponse,
  BotQueueResponse,
  BotVoiceChannel,
  BotVoiceChannelsResponse,
  LoopMode,
  PlaybackTarget,
  Song,
} from "@/types/bot-api";
import type { PlaylistItem } from "@/types/playlists";

type DashboardControlPanelProps = {
  displayName: string;
};

type PlaybackState = "idle" | "loading" | "buffering" | "playing" | "paused" | "stopped" | "error";

const loopModes: LoopMode[] = ["off", "song", "queue"];
const playbackTargets: PlaybackTarget[] = ["discord", "browser"];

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
  const [playbackTarget, setPlaybackTarget] = useState<PlaybackTarget>("discord");
  const [isQueueExpanded, setIsQueueExpanded] = useState(false);
  const [browserSessionId] = useState(() => crypto.randomUUID());
  const [browserAudioUrl, setBrowserAudioUrl] = useState<string | null>(null);
  const [playbackState, setPlaybackState] = useState<PlaybackState>("idle");
  const [statusMessage, setStatusMessage] = useState(t("status.idle"));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playbackEventEpochRef = useRef(0);

  const selectedGuild = guilds.find((guild) => guild.id === selectedGuildId) ?? null;
  const selectedChannel = channels.find((channel) => channel.id === selectedChannelId) ?? null;
  const isBrowserPlayback = playbackTarget === "browser";
  const commandBusy = isPending || playbackState === "loading";
  const hasBrowserQueue = Boolean(currentSong || queuedSongs.length > 0);
  const canControl = (isBrowserPlayback || Boolean(selectedGuildId && selectedChannelId)) && !commandBusy;
  const canUseQueueCommands = (isBrowserPlayback ? hasBrowserQueue : Boolean(selectedGuildId)) && !commandBusy;

  useEffect(() => {
    if (!browserAudioUrl || !isBrowserPlayback) {
      return;
    }

    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    audio.play().then(() => {
      setPlaybackState("playing");
      setStatusMessage(t("status.browserPlaying"));
    }).catch((error) => {
      setPlaybackState("paused");
      setErrorMessage(getErrorMessage(error));
      setStatusMessage(t("status.browserAutoplayBlocked"));
    });
  }, [browserAudioUrl, isBrowserPlayback, t]);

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
    const epoch = ++playbackEventEpochRef.current;

    if (isBrowserPlayback || !selectedGuildId) {
      return;
    }

    let latestEpoch = -1;
    let latestRevision = -1;
    const events = new EventSource(`/api/bot/guilds/${encodeURIComponent(selectedGuildId)}/playback/events`);
    events.addEventListener("open", () => {
      // A reconnect may target a restarted bot whose in-memory epoch restarted.
      latestEpoch = -1;
      latestRevision = -1;
    });
    const handleSnapshot = (event: MessageEvent<string>) => {
      const snapshot = parsePlaybackSnapshot(event.data);

      if (
        !snapshot ||
        snapshot.guildId !== selectedGuildId ||
        epoch !== playbackEventEpochRef.current ||
        (snapshot.epoch === latestEpoch && snapshot.revision <= latestRevision) ||
        snapshot.epoch < latestEpoch
      ) {
        return;
      }

      latestEpoch = snapshot.epoch;
      latestRevision = snapshot.revision;
      setCurrentSong(snapshot.currentSong);
      setQueuedSongs(snapshot.songs);
      setLoop(snapshot.loop);
      setPlaybackState(snapshot.status);
      setErrorMessage(null);
      setStatusMessage(snapshot.currentSong ? t("status.queueLoaded") : t("status.noTrack"));
    };

    events.addEventListener("snapshot", handleSnapshot);

    return () => {
      events.removeEventListener("snapshot", handleSnapshot);
      events.close();

      if (epoch === playbackEventEpochRef.current) {
        playbackEventEpochRef.current += 1;
      }
    };
  }, [isBrowserPlayback, selectedGuildId, t]);

  useEffect(() => {
    if (isBrowserPlayback) {
      let ignore = false;

      async function loadBrowserContext() {
        const queueData = await fetchJson<BotBrowserQueueResponse>(`/api/bot/browser/${browserSessionId}/queue`).catch(() => null);

        if (ignore) {
          return;
        }

        setChannels([]);
        setSelectedChannelId("");

        if (queueData?.ok) {
          syncBrowserQueue(queueData.data);
          setPlaybackState(queueData.data.currentSong ? "playing" : "idle");
          setStatusMessage(queueData.data.currentSong ? t("status.queueLoaded") : t("status.noTrack"));
        } else {
          setCurrentSong(null);
          setQueuedSongs([]);
          setLoop("off");
          setBrowserAudioUrl(null);
          setPlaybackState("idle");
          setStatusMessage(t("status.noTrack"));
        }
      }

      void loadBrowserContext();

      return () => {
        ignore = true;
      };
    }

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
          syncQueue(queueData as BotQueueResponse);
          setPlaybackState(queueData.data.currentSong ? "playing" : "idle");
          setStatusMessage(queueData.data.currentSong ? t("status.queueLoaded") : t("status.noTrack"));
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
  }, [browserSessionId, isBrowserPlayback, selectedGuildId, selectedChannelId, t]);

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
    if (isBrowserPlayback) {
      const queueData = await fetchJson<BotBrowserQueueResponse>(`/api/bot/browser/${browserSessionId}/queue`).catch(() => null);

      if (queueData?.ok) {
        syncBrowserQueue(queueData.data);
        setPlaybackState(nextState ?? (queueData.data.currentSong ? "playing" : "idle"));
      } else {
        setCurrentSong(null);
        setQueuedSongs([]);
        setBrowserAudioUrl(null);
        setPlaybackState(nextState ?? "idle");
      }

      return;
    }

    if (!selectedGuildId) {
      return;
    }

    const queueData = await fetchJson<BotQueueResponse>(`/api/bot/guilds/${selectedGuildId}/queue`).catch(() => null);

    if (queueData?.ok) {
      syncQueue(queueData);
      setPlaybackState(nextState ?? (queueData.data.currentSong ? "playing" : "idle"));
    }
  }

  function syncQueue(queueData: BotQueueResponse) {
    setCurrentSong(queueData.data.currentSong);
    setQueuedSongs(queueData.data.songs);
    setLoop(queueData.data.loop);
  }

  function syncBrowserQueue(queue: BotBrowserQueue) {
    setCurrentSong(queue.currentSong);
    setQueuedSongs(queue.songs);
    setLoop(queue.loop);
    setBrowserAudioUrl(getBrowserStreamUrl(queue));
  }

  function handlePlay() {
    runCommand(async () => {
      if (!youtubeLink.trim() || (!isBrowserPlayback && (!selectedGuildId || !selectedChannelId))) {
        throw new Error(isBrowserPlayback ? t("errors.missingBrowserPlayContext") : t("errors.missingPlayContext"));
      }

      setStatusMessage(t("status.buffering"));

      if (isBrowserPlayback) {
        const data = await fetchJson<BotBrowserPlayResponse>(`/api/bot/browser/${browserSessionId}/play`, {
          body: JSON.stringify({ link: youtubeLink.trim() }),
          method: "POST",
        });
        syncBrowserQueue(data.data.queue);
      } else {
        await fetchJson<BotCommandResponse>("/api/bot/commands/play", {
          body: JSON.stringify({ guildId: selectedGuildId, link: youtubeLink.trim(), voiceChannelId: selectedChannelId }),
          method: "POST",
        });
      }

      setYoutubeLink("");
      setStatusMessage(isBrowserPlayback ? t("status.browserPlaying") : t("status.playing"));
       if (isBrowserPlayback) {
         await refreshQueue("playing");
       }
    });
  }

  function handlePlaylistItemCommand(item: PlaylistItem, action: "play" | "queue") {
    runCommand(async () => {
      if (!isBrowserPlayback && (!selectedGuildId || !selectedChannelId)) {
        throw new Error(isBrowserPlayback ? t("errors.missingBrowserPlaylistTarget") : t("errors.missingPlaylistTarget"));
      }

      setStatusMessage(action === "play" ? t("status.playlistItemPlaying", { title: item.name }) : t("status.playlistItemQueued", { title: item.name }));

      if (isBrowserPlayback) {
        const data = await fetchJson<BotBrowserPlayResponse>(`/api/bot/browser/${browserSessionId}/play`, {
          body: JSON.stringify({ link: item.youtubeUrl }),
          method: "POST",
        });
        syncBrowserQueue(data.data.queue);
      } else {
        await fetchJson<BotCommandResponse>("/api/bot/commands/play", {
          body: JSON.stringify({ guildId: selectedGuildId, link: item.youtubeUrl, voiceChannelId: selectedChannelId }),
          method: "POST",
        });
      }

       if (isBrowserPlayback) {
         await refreshQueue("playing");
       }
    });
  }

  function handleSimpleCommand(command: "pause" | "resume" | "skip" | "stop", nextState: PlaybackState, message: string) {
    runCommand(async () => {
      if (!isBrowserPlayback && !selectedGuildId) {
        throw new Error(t("errors.missingGuild"));
      }

      setStatusMessage(message);

      if (isBrowserPlayback) {
        await handleBrowserSimpleCommand(command, nextState);
        return;
      }

      await fetchJson<BotCommandResponse>(`/api/bot/commands/${command}`, {
        body: JSON.stringify({ guildId: selectedGuildId }),
        method: "POST",
      });

      // Discord playback state is reconciled by its authoritative SSE snapshot.
    });
  }

  async function handleBrowserSimpleCommand(command: "pause" | "resume" | "skip" | "stop", nextState: PlaybackState) {
    const audio = audioRef.current;

    if (command === "pause") {
      audio?.pause();
      setPlaybackState("paused");
      return;
    }

    if (command === "resume") {
      await audio?.play();
      setPlaybackState("playing");
      return;
    }

    if (command === "stop") {
      audio?.pause();
      setBrowserAudioUrl(null);
      const data = await fetchJson<BotBrowserQueueResponse>(`/api/bot/browser/${browserSessionId}/stop`, {
        body: JSON.stringify({}),
        method: "POST",
      });
      syncBrowserQueue(data.data);
      setPlaybackState(nextState);
      return;
    }

    const data = await fetchJson<BotBrowserQueueResponse>(`/api/bot/browser/${browserSessionId}/skip`, {
      body: JSON.stringify({}),
      method: "POST",
    });
    const nextUrl = getBrowserStreamUrl(data.data);
    syncBrowserQueue(data.data);
    if (nextUrl && nextUrl === browserAudioUrl) {
      await replayCurrentBrowserAudio();
    }
    setPlaybackState(data.data.currentSong ? "playing" : "idle");
  }

  async function replayCurrentBrowserAudio() {
    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    audio.currentTime = 0;
    await audio.play();
  }

  function handleBrowserEnded() {
    if (!isBrowserPlayback) {
      return;
    }

    runCommand(async () => {
      const data = await fetchJson<BotBrowserQueueResponse>(`/api/bot/browser/${browserSessionId}/skip`, {
        body: JSON.stringify({}),
        method: "POST",
      });
      const nextUrl = getBrowserStreamUrl(data.data);
      syncBrowserQueue(data.data);
      if (nextUrl && nextUrl === browserAudioUrl) {
        await replayCurrentBrowserAudio();
      }
      setPlaybackState(data.data.currentSong ? "playing" : "idle");
      setStatusMessage(data.data.currentSong ? t("status.browserPlaying") : t("status.noTrack"));
    });
  }

  function handleLoopChange(mode: LoopMode) {
    runCommand(async () => {
      if (!isBrowserPlayback && !selectedGuildId) {
        throw new Error(t("errors.missingGuild"));
      }

      setLoop(mode);
      setStatusMessage(t("status.loopChanged", { mode: getLoopLabel(mode, t) }));

      if (isBrowserPlayback) {
        const data = await fetchJson<BotBrowserQueueResponse>(`/api/bot/browser/${browserSessionId}/loop`, {
          body: JSON.stringify({ mode }),
          method: "POST",
        });
        syncBrowserQueue(data.data);
        setPlaybackState(playbackState === "paused" ? "paused" : currentSong ? "playing" : "idle");
        return;
      }

      await fetchJson<BotCommandResponse>("/api/bot/commands/loop", {
        body: JSON.stringify({ guildId: selectedGuildId, mode }),
        method: "POST",
      });
       // Discord queue state is reconciled by its authoritative SSE snapshot.
    });
  }

  function handleQueueRemove(index: number) {
    runCommand(async () => {
      if (!isBrowserPlayback && !selectedGuildId) {
        throw new Error(t("errors.missingGuild"));
      }

      setStatusMessage(t("status.queueItemRemoved"));

      if (isBrowserPlayback) {
        const data = await fetchJson<BotBrowserQueueActionResponse>(`/api/bot/browser/${browserSessionId}/queue-remove`, {
          body: JSON.stringify({ index }),
          method: "POST",
        });
        syncBrowserQueue(data.data);
        setPlaybackState(data.data.currentSong ? "playing" : "idle");
        return;
      }

      await fetchJson<BotQueueActionResponse>("/api/bot/commands/queue-remove", {
        body: JSON.stringify({ guildId: selectedGuildId, index }),
        method: "POST",
      });
       // Discord queue state is reconciled by its authoritative SSE snapshot.
    });
  }

  function handleQueueMove(fromIndex: number, toIndex: number) {
    runCommand(async () => {
      if (!isBrowserPlayback && !selectedGuildId) {
        throw new Error(t("errors.missingGuild"));
      }

      setStatusMessage(t("status.queueItemMoved"));

      if (isBrowserPlayback) {
        const data = await fetchJson<BotBrowserQueueActionResponse>(`/api/bot/browser/${browserSessionId}/queue-move`, {
          body: JSON.stringify({ fromIndex, toIndex }),
          method: "POST",
        });
        syncBrowserQueue(data.data);
        setPlaybackState(data.data.currentSong ? "playing" : "idle");
        return;
      }

      await fetchJson<BotQueueActionResponse>("/api/bot/commands/queue-move", {
        body: JSON.stringify({ guildId: selectedGuildId, fromIndex, toIndex }),
        method: "POST",
      });
       // Discord queue state is reconciled by its authoritative SSE snapshot.
    });
  }

  function handleQueuePlayNow(index: number) {
    runCommand(async () => {
      if (!isBrowserPlayback && !selectedGuildId) {
        throw new Error(t("errors.missingGuild"));
      }

      setStatusMessage(t("status.queueItemPlayingNow"));

      if (isBrowserPlayback) {
        const previousUrl = browserAudioUrl;
        const data = await fetchJson<BotBrowserQueueActionResponse>(`/api/bot/browser/${browserSessionId}/queue-play-now`, {
          body: JSON.stringify({ index }),
          method: "POST",
        });
        const nextUrl = getBrowserStreamUrl(data.data);
        syncBrowserQueue(data.data);
        if (nextUrl && nextUrl === previousUrl) {
          await replayCurrentBrowserAudio();
        }
        setPlaybackState(data.data.currentSong ? "playing" : "idle");
        return;
      }

      await fetchJson<BotQueueActionResponse>("/api/bot/commands/queue-play-now", {
        body: JSON.stringify({ guildId: selectedGuildId, index }),
        method: "POST",
      });
       // Discord queue state is reconciled by its authoritative SSE snapshot.
    });
  }

  return (
    <section className="pb-56 sm:pb-40 lg:pb-24" aria-label={t("aria")}>
      <div className="grid gap-5">
        <SessionDock
          channels={channels}
          canUseQueueCommands={canUseQueueCommands}
          errorMessage={errorMessage}
          guilds={guilds}
          loop={loop}
          onChannelChange={setSelectedChannelId}
          onGuildChange={setSelectedGuildId}
          onLoopChange={handleLoopChange}
          onPlaybackTargetChange={setPlaybackTarget}
          playbackTarget={playbackTarget}
          selectedChannel={selectedChannel}
          selectedChannelId={selectedChannelId}
          selectedGuild={selectedGuild}
          selectedGuildId={selectedGuildId}
          statusMessage={statusMessage}
          t={t}
        />
        <PlaylistExplorer
          canControl={canControl}
          onAddToQueue={(item) => handlePlaylistItemCommand(item, "queue")}
          onPlay={(item) => handlePlaylistItemCommand(item, "play")}
        />
      </div>

      <DashboardFooter
        canControl={canControl}
        canUseQueueCommands={canUseQueueCommands}
        commandBusy={commandBusy}
        currentSong={currentSong}
        isQueueExpanded={isQueueExpanded}
        isPending={isPending}
        onMoveQueueItem={handleQueueMove}
        onPause={() => handleSimpleCommand("pause", "paused", t("status.pausing"))}
        onPlay={() => handleSimpleCommand("resume", "playing", t("status.resuming"))}
        onPlayQueueItemNow={handleQueuePlayNow}
        onRemoveQueueItem={handleQueueRemove}
        onSkip={() => handleSimpleCommand("skip", "playing", t("status.skipping"))}
        onStop={() => handleSimpleCommand("stop", "stopped", t("status.stopping"))}
        onSubmitTrack={handlePlay}
        onToggleQueueExpanded={() => setIsQueueExpanded((expanded) => !expanded)}
        playbackState={playbackState}
        queuedSongs={queuedSongs}
        t={t}
        youtubeLink={youtubeLink}
        onYoutubeLinkChange={setYoutubeLink}
      />
      <audio
        className="hidden"
        onEnded={handleBrowserEnded}
        onError={() => {
          if (isBrowserPlayback && browserAudioUrl) {
            setPlaybackState("error");
            setErrorMessage(t("status.browserStreamFailed"));
          }
        }}
        ref={audioRef}
        src={browserAudioUrl ?? undefined}
      />
    </section>
  );
}

type DashboardTranslations = ReturnType<typeof useTranslations<"dashboard.control">>;

function SessionDock({
  channels,
  canUseQueueCommands,
  errorMessage,
  guilds,
  loop,
  onChannelChange,
  onGuildChange,
  onLoopChange,
  onPlaybackTargetChange,
  playbackTarget,
  selectedChannel,
  selectedChannelId,
  selectedGuild,
  selectedGuildId,
  statusMessage,
  t,
}: {
  channels: BotVoiceChannel[];
  canUseQueueCommands: boolean;
  errorMessage: string | null;
  guilds: BotGuild[];
  loop: LoopMode;
  onChannelChange: (channelId: string) => void;
  onGuildChange: (guildId: string) => void;
  onLoopChange: (mode: LoopMode) => void;
  onPlaybackTargetChange: (target: PlaybackTarget) => void;
  playbackTarget: PlaybackTarget;
  selectedChannel: BotVoiceChannel | null;
  selectedChannelId: string;
  selectedGuild: BotGuild | null;
  selectedGuildId: string;
  statusMessage: string;
  t: DashboardTranslations;
}) {
  return (
    <div className="min-w-0 crt-panel corner-brackets neon-cyan-border p-3 sm:p-4">
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.52fr)] xl:items-start">
        <div className="min-w-0">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block min-w-0">
              <span className="font-label text-[0.62rem] uppercase tracking-[0.14em] text-[var(--primary)]">{t("guildLabel")}</span>
              <div className="relative mt-2">
                <select
                  className="h-12 w-full appearance-none border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] py-0 pl-3 pr-10 text-sm text-[var(--on-surface)] outline-none transition-colors focus:border-[var(--secondary-container)] focus:ring-2 focus:ring-[rgba(0,251,251,0.22)]"
                  onChange={(event) => onGuildChange(event.target.value)}
                  value={selectedGuildId}
                >
                  <option value="">{t("guildPlaceholder")}</option>
                  {guilds.map((guild) => (
                    <option key={guild.id} value={guild.id}>{guild.name}</option>
                  ))}
                </select>
                <svg aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--secondary-container)]" fill="none" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path d="M7 10l5 5 5-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
                </svg>
              </div>
            </label>

            <label className="block min-w-0">
              <span className="font-label text-[0.62rem] uppercase tracking-[0.14em] text-[var(--primary)]">{t("channelLabel")}</span>
              <div className="relative mt-2">
                <select
                  className="h-12 w-full appearance-none border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] py-0 pl-3 pr-10 text-sm text-[var(--on-surface)] outline-none transition-colors focus:border-[var(--secondary-container)] focus:ring-2 focus:ring-[rgba(0,251,251,0.22)] disabled:opacity-50"
                  disabled={!selectedGuildId || channels.length === 0}
                  onChange={(event) => onChannelChange(event.target.value)}
                  value={selectedChannelId}
                >
                  <option value="">{t("channelPlaceholder")}</option>
                  {channels.map((channel) => (
                    <option key={channel.id} value={channel.id}>{channel.name}</option>
                  ))}
                </select>
                <svg aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--secondary-container)]" fill="none" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path d="M7 10l5 5 5-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
                </svg>
              </div>
            </label>
          </div>
        </div>

        <div className="min-w-0 border border-[var(--outline-variant)] bg-[rgba(14,14,14,0.72)] p-3">
          <div className="mb-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="font-label text-[0.62rem] uppercase tracking-[0.14em] text-[var(--primary)]">{t("playbackTargetTitle")}</p>
              <p className="hidden truncate text-xs text-[var(--on-surface-muted)] md:block">{t("playbackTargetCopy")}</p>
            </div>
            <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={t("playbackTargetTitle")}>
              {playbackTargets.map((target) => (
                <button
                  aria-checked={playbackTarget === target}
                  className={`font-label inline-flex h-10 min-w-0 items-center justify-center overflow-hidden whitespace-nowrap border px-1.5 text-[0.52rem] uppercase leading-none tracking-[0.04em] transition-colors active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(0,251,251,0.35)] ${playbackTarget === target ? "border-[var(--secondary-container)] bg-[var(--secondary-soft)] text-[var(--secondary-container)] shadow-[0_0_8px_rgba(0,251,251,0.22)]" : "border-[var(--outline-variant)] bg-[var(--surface-container-low)] text-[var(--on-surface-muted)] hover:border-[var(--primary-container)] hover:text-[var(--primary)]"}`}
                  key={target}
                  onClick={() => onPlaybackTargetChange(target)}
                  role="radio"
                  type="button"
                >
                  {t(`playbackTarget.${target}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="font-label text-[0.62rem] uppercase tracking-[0.14em] text-[var(--primary)]">{t("loopTitle")}</p>
            <p className="hidden truncate text-xs text-[var(--on-surface-muted)] md:block">{t("loopCopy")}</p>
          </div>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={t("loopTitle")}>
            {loopModes.map((mode) => (
              <button
                aria-checked={loop === mode}
                className={`font-label inline-flex h-10 min-w-0 items-center justify-center overflow-hidden whitespace-nowrap border px-1.5 text-[0.5rem] uppercase leading-none tracking-[0.03em] transition-colors active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(0,251,251,0.35)] disabled:cursor-not-allowed disabled:opacity-45 sm:text-[0.52rem] ${loop === mode ? "border-[var(--secondary-container)] bg-[var(--secondary-soft)] text-[var(--secondary-container)] shadow-[0_0_8px_rgba(0,251,251,0.22)]" : "border-[var(--outline-variant)] bg-[var(--surface-container-low)] text-[var(--on-surface-muted)] hover:border-[var(--primary-container)] hover:text-[var(--primary)]"}`}
                disabled={!canUseQueueCommands}
                key={mode}
                onClick={() => onLoopChange(mode)}
                role="radio"
                type="button"
              >
                {getLoopLabel(mode, t)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div aria-live="polite" className="mt-3 flex min-w-0 flex-col gap-2 border-l-2 border-[var(--secondary-container)] bg-[var(--surface-container-lowest)] px-3 py-2 text-sm text-[var(--on-surface-muted)] sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 break-words" role={errorMessage ? "alert" : undefined}>
          <span className="font-label text-[var(--secondary-container)]">$</span> {errorMessage ?? statusMessage}
        </p>
        <p className="font-label shrink-0 truncate text-[0.62rem] uppercase tracking-[0.12em] text-[var(--outline)]">
          guild:{selectedGuild?.name ?? t("noGuild")} // {playbackTarget === "browser" ? "browser:local" : `voice:${selectedChannel?.name ?? t("noChannel")}`}
        </p>
      </div>
    </div>
  );
}

function DashboardFooter({
  canControl,
  canUseQueueCommands,
  commandBusy,
  currentSong,
  isQueueExpanded,
  isPending,
  onMoveQueueItem,
  onPause,
  onPlay,
  onPlayQueueItemNow,
  onRemoveQueueItem,
  onSkip,
  onStop,
  onSubmitTrack,
  onToggleQueueExpanded,
  onYoutubeLinkChange,
  playbackState,
  queuedSongs,
  t,
  youtubeLink,
}: {
  canControl: boolean;
  canUseQueueCommands: boolean;
  commandBusy: boolean;
  currentSong: Song | null;
  isQueueExpanded: boolean;
  isPending: boolean;
  onMoveQueueItem: (fromIndex: number, toIndex: number) => void;
  onPause: () => void;
  onPlay: () => void;
  onPlayQueueItemNow: (index: number) => void;
  onRemoveQueueItem: (index: number) => void;
  onSkip: () => void;
  onStop: () => void;
  onSubmitTrack: () => void;
  onToggleQueueExpanded: () => void;
  onYoutubeLinkChange: (link: string) => void;
  playbackState: PlaybackState;
  queuedSongs: Song[];
  t: DashboardTranslations;
  youtubeLink: string;
}) {
  const footerClassName = `fixed inset-x-0 bottom-0 z-50 border-t border-[rgba(188,19,254,0.65)] bg-[rgba(14,14,14,0.94)] px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_0_18px_rgba(188,19,254,0.24)] backdrop-blur transition-[max-height,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${isQueueExpanded ? "max-h-[82vh] overflow-hidden shadow-[0_-18px_42px_rgba(188,19,254,0.18)]" : "max-h-44 overflow-hidden"}`;

  return (
    <footer className={footerClassName} aria-label={t("footerAria")}>
      <QueueToggleButton isQueueExpanded={isQueueExpanded} onToggleQueueExpanded={onToggleQueueExpanded} queuedSongs={queuedSongs} t={t} />
      <div className={`mx-auto max-w-[1536px] pr-14 ${isQueueExpanded ? "grid h-full gap-3" : "grid items-center gap-3 lg:grid-cols-[minmax(280px,1fr)_minmax(430px,0.9fr)]"}`}>
        {isQueueExpanded ? (
          <>
            <FloatingPlayer
              canUseQueueCommands={canUseQueueCommands}
              commandBusy={commandBusy}
              currentSong={currentSong}
              onPause={onPause}
              onPlay={onPlay}
              onSkip={onSkip}
              onStop={onStop}
              playbackState={playbackState}
              t={t}
            />
            <QueueDrawer
              canUseQueueCommands={canUseQueueCommands}
              commandBusy={commandBusy}
              isQueueExpanded={isQueueExpanded}
              onMoveQueueItem={onMoveQueueItem}
              onPlayQueueItemNow={onPlayQueueItemNow}
              onRemoveQueueItem={onRemoveQueueItem}
              queuedSongs={queuedSongs}
              t={t}
            />
            <FooterYoutubeInput canControl={canControl} commandBusy={commandBusy} isPending={isPending} onSubmitTrack={onSubmitTrack} onYoutubeLinkChange={onYoutubeLinkChange} t={t} youtubeLink={youtubeLink} />
          </>
        ) : (
          <>
            <FooterYoutubeInput canControl={canControl} commandBusy={commandBusy} isPending={isPending} onSubmitTrack={onSubmitTrack} onYoutubeLinkChange={onYoutubeLinkChange} t={t} youtubeLink={youtubeLink} />
            <FloatingPlayer
              canUseQueueCommands={canUseQueueCommands}
              commandBusy={commandBusy}
              currentSong={currentSong}
              onPause={onPause}
              onPlay={onPlay}
              onSkip={onSkip}
              onStop={onStop}
              playbackState={playbackState}
              t={t}
            />
          </>
        )}
      </div>
    </footer>
  );
}

function QueueToggleButton({
  isQueueExpanded,
  onToggleQueueExpanded,
  queuedSongs,
  t,
}: {
  isQueueExpanded: boolean;
  onToggleQueueExpanded: () => void;
  queuedSongs: Song[];
  t: DashboardTranslations;
}) {
  return (
    <button
      aria-expanded={isQueueExpanded}
      aria-label={isQueueExpanded ? t("queueDrawerClose") : t("queueDrawerToggle")}
      className={`absolute right-4 top-3 z-10 inline-flex h-12 w-12 items-center justify-center border border-[rgba(0,251,251,0.55)] bg-[rgba(14,14,14,0.92)] text-[var(--secondary-container)] shadow-[0_0_12px_rgba(0,251,251,0.18)] transition-[transform,background-color,border-color,box-shadow] duration-300 ease-out hover:border-[var(--secondary-container)] hover:bg-[var(--secondary-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(0,251,251,0.35)] ${isQueueExpanded ? "rotate-180 shadow-[0_0_18px_rgba(0,251,251,0.34)]" : "rotate-0"}`}
      onClick={onToggleQueueExpanded}
      type="button"
    >
      <span className="sr-only">{isQueueExpanded ? t("queueDrawerClose") : t("queueDrawerToggle")}</span>
      <span aria-hidden="true" className="font-label text-lg leading-none">⌃</span>
      <span className="font-label absolute -bottom-1.5 -right-1.5 min-w-5 border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-1 text-center text-[0.55rem] leading-4 text-[var(--primary)]">
        {queuedSongs.length}
      </span>
    </button>
  );
}

function FooterYoutubeInput({
  canControl,
  commandBusy,
  isPending,
  onSubmitTrack,
  onYoutubeLinkChange,
  t,
  youtubeLink,
}: {
  canControl: boolean;
  commandBusy: boolean;
  isPending: boolean;
  onSubmitTrack: () => void;
  onYoutubeLinkChange: (link: string) => void;
  t: DashboardTranslations;
  youtubeLink: string;
}) {
  return (
    <form className="self-center" onSubmit={(event) => { event.preventDefault(); onSubmitTrack(); }}>
      <div className="grid grid-cols-[minmax(0,1fr)_112px] items-center gap-2">
        <div className="flex h-12 items-center border border-[var(--secondary-container)] bg-[rgba(14,14,14,0.88)] shadow-[0_0_8px_rgba(0,251,251,0.1)] transition focus-within:ring-2 focus-within:ring-[rgba(0,251,251,0.22)]">
          <span className="font-label px-3 text-[var(--secondary-container)]">&gt;</span>
          <input
            className="h-full w-full bg-transparent pr-3 text-sm text-[var(--on-surface)] outline-none placeholder:text-[var(--outline)]"
            id="youtube-footer-link"
            aria-label={t("youtubeLabel")}
            onChange={(event) => onYoutubeLinkChange(event.target.value)}
            placeholder={t("youtubePlaceholder")}
            type="url"
            value={youtubeLink}
          />
        </div>
        <button className="arcade-button h-12 whitespace-nowrap px-3 text-xs disabled:opacity-45" disabled={!canControl || !youtubeLink.trim()} type="submit">
          {isPending || commandBusy ? t("buttons.loading") : t("buttons.addTrack")}
        </button>
      </div>
    </form>
  );
}

function FloatingPlayer({
  canUseQueueCommands,
  commandBusy,
  currentSong,
  onPause,
  onPlay,
  onSkip,
  onStop,
  playbackState,
  t,
}: {
  canUseQueueCommands: boolean;
  commandBusy: boolean;
  currentSong: Song | null;
  onPause: () => void;
  onPlay: () => void;
  onSkip: () => void;
  onStop: () => void;
  playbackState: PlaybackState;
  t: DashboardTranslations;
}) {
  const hasTrack = Boolean(currentSong);
  const canResume = canUseQueueCommands && playbackState === "paused" && hasTrack && !commandBusy;
  const canControlTrack = canUseQueueCommands && hasTrack && !commandBusy;

  return (
    <aside aria-label={t("nowPlaying")} aria-live="polite" className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex h-12 min-w-0 items-center border border-[rgba(188,19,254,0.65)] bg-[rgba(14,14,14,0.88)] px-3 shadow-[0_0_10px_rgba(188,19,254,0.2)]">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Equalizer active={playbackState === "playing" && hasTrack} />
          <div className="min-w-0">
            <p className="font-label text-[0.55rem] uppercase leading-none tracking-[0.14em] text-[var(--secondary-container)]">{t("nowPlaying")}</p>
            <h3 className="mt-1 truncate text-xs font-bold uppercase leading-tight text-[var(--secondary)]">{currentSong?.title ?? t("playerEmpty")}</h3>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 sm:shrink-0" role="group" aria-label={t("playbackControls")}>
        <PlayerIconButton disabled={!canResume} label={t("buttons.play")} icon="play" onClick={onPlay} />
        <PlayerIconButton disabled={!canControlTrack || playbackState === "paused"} label={t("buttons.pause")} icon="pause" onClick={onPause} secondary />
        <PlayerIconButton disabled={!canControlTrack} label={t("buttons.stop")} icon="stop" onClick={onStop} />
        <PlayerIconButton disabled={!canControlTrack} label={t("buttons.skip")} icon="skip" onClick={onSkip} secondary />
      </div>
    </aside>
  );
}

function QueueDrawer({
  canUseQueueCommands,
  commandBusy,
  isQueueExpanded,
  onMoveQueueItem,
  onPlayQueueItemNow,
  onRemoveQueueItem,
  queuedSongs,
  t,
}: {
  canUseQueueCommands: boolean;
  commandBusy: boolean;
  isQueueExpanded: boolean;
  onMoveQueueItem: (fromIndex: number, toIndex: number) => void;
  onPlayQueueItemNow: (index: number) => void;
  onRemoveQueueItem: (index: number) => void;
  queuedSongs: Song[];
  t: DashboardTranslations;
}) {
  return (
    <section className={`min-h-0 overflow-hidden border border-[var(--outline-variant)] bg-[rgba(14,14,14,0.72)] transition-[opacity,transform] delay-75 duration-300 ease-out ${isQueueExpanded ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"}`} aria-label={t("queueDrawerTitle")}>
      <div className="flex items-center justify-between gap-3 border-b border-[var(--outline-variant)] px-3 py-2">
        <h2 className="font-label text-[0.62rem] uppercase tracking-[0.14em] text-[var(--primary)]">{t("queueDrawerTitle")}</h2>
        <span className="font-label text-[0.58rem] uppercase tracking-[0.12em] text-[var(--outline)]">{t("queueCount", { count: queuedSongs.length })}</span>
      </div>
      {queuedSongs.length === 0 ? (
        <p className="px-3 py-6 text-sm text-[var(--on-surface-muted)]">{t("queueEmpty")}</p>
      ) : (
        <ol className="max-h-[42vh] overflow-y-auto px-2 py-2">
          {queuedSongs.map((song, index) => (
            <QueueSongRow
              canUseQueueCommands={canUseQueueCommands}
              commandBusy={commandBusy}
              index={index}
              isLast={index === queuedSongs.length - 1}
              key={`${song.url}-${index}`}
              onMoveQueueItem={onMoveQueueItem}
              onPlayQueueItemNow={onPlayQueueItemNow}
              onRemoveQueueItem={onRemoveQueueItem}
              song={song}
              t={t}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

function QueueSongRow({
  canUseQueueCommands,
  commandBusy,
  index,
  isLast,
  onMoveQueueItem,
  onPlayQueueItemNow,
  onRemoveQueueItem,
  song,
  t,
}: {
  canUseQueueCommands: boolean;
  commandBusy: boolean;
  index: number;
  isLast: boolean;
  onMoveQueueItem: (fromIndex: number, toIndex: number) => void;
  onPlayQueueItemNow: (index: number) => void;
  onRemoveQueueItem: (index: number) => void;
  song: Song;
  t: DashboardTranslations;
}) {
  const controlsDisabled = !canUseQueueCommands || commandBusy;

  return (
    <li className="grid gap-2 border-b border-[rgba(255,255,255,0.08)] px-2 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="grid min-w-0 grid-cols-[72px_minmax(0,1fr)] items-center gap-3">
        <div className="relative h-12 w-[72px] overflow-hidden border border-[var(--outline-variant)] bg-[var(--surface-container-low)] shadow-[0_0_10px_rgba(0,251,251,0.08)]">
          {song.thumbnailUrl ? (
            <img
              alt={t("thumbnailAlt", { title: song.title })}
              className="h-full w-full object-cover"
              loading="lazy"
              src={song.thumbnailUrl}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[var(--secondary-container)]">
              <PlaybackIcon type="play" />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <p className="font-label text-[0.56rem] uppercase tracking-[0.12em] text-[var(--secondary-container)]">#{index + 1} // {song.duration}</p>
          <h3 className="mt-1 truncate text-sm font-bold uppercase text-[var(--on-surface)]">{song.title}</h3>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1.5 sm:flex sm:shrink-0">
        <QueueActionButton disabled={controlsDisabled} label={t("queuePlayNow")} onClick={() => onPlayQueueItemNow(index)}>
          ▶
        </QueueActionButton>
        <QueueActionButton disabled={controlsDisabled || index === 0} label={t("queueMoveUp")} onClick={() => onMoveQueueItem(index, index - 1)}>
          ↑
        </QueueActionButton>
        <QueueActionButton disabled={controlsDisabled || isLast} label={t("queueMoveDown")} onClick={() => onMoveQueueItem(index, index + 1)}>
          ↓
        </QueueActionButton>
        <QueueActionButton disabled={controlsDisabled} label={t("queueRemove")} onClick={() => onRemoveQueueItem(index)}>
          ×
        </QueueActionButton>
      </div>
    </li>
  );
}

function QueueActionButton({ children, disabled, label, onClick }: { children: ReactNode; disabled: boolean; label: string; onClick: () => void }) {
  return (
    <button
      aria-label={label}
      className="inline-flex h-9 min-w-9 items-center justify-center border border-[var(--outline-variant)] bg-[var(--surface-container-low)] px-2 text-xs font-bold text-[var(--secondary-container)] transition-colors hover:border-[var(--secondary-container)] hover:bg-[var(--secondary-soft)] disabled:cursor-not-allowed disabled:opacity-35"
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

function PlayerIconButton({ disabled, icon, label, onClick, secondary = false }: { disabled: boolean; icon: "pause" | "play" | "skip" | "stop"; label: string; onClick: () => void; secondary?: boolean }) {
  return (
    <button
      aria-label={label}
      className={`arcade-button inline-flex h-12 w-12 items-center justify-center px-2.5 text-xs disabled:opacity-35 ${secondary ? "arcade-button-secondary" : ""}`}
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      <PlaybackIcon type={icon} />
    </button>
  );
}

function PlaybackIcon({ type }: { type: "pause" | "play" | "skip" | "stop" }) {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      {type === "play" ? <path d="M8 5l10 7-10 7V5z" fill="currentColor" /> : null}
      {type === "pause" ? <path d="M9 5v14M15 5v14" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" /> : null}
      {type === "stop" ? <path d="M7 7h10v10H7V7z" fill="currentColor" /> : null}
      {type === "skip" ? <path d="M6 6l8 6-8 6V6zM17 6v12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /> : null}
    </svg>
  );
}

function Equalizer({ active }: { active: boolean }) {
  const bars = [40, 72, 52, 88, 62];

  return (
    <div className="flex h-6 items-end gap-1" aria-hidden="true">
      {bars.map((height, index) => (
        <span
          className={`equalizer-bar w-1.5 bg-[var(--secondary-container)] shadow-[0_0_10px_rgba(0,251,251,0.42)] ${active ? "equalizer-bar-active" : "opacity-35"}`}
          key={`${height}-${index}`}
          style={{ animationDelay: `${index * -120}ms`, height: `${active ? height : 28}%` }}
        />
      ))}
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

function getLoopLabel(mode: LoopMode, t: DashboardTranslations) {
  return t(`loop.${mode}`);
}

function getBrowserStreamUrl(queue: BotBrowserQueue) {
  if (!queue.currentStreamUrl) {
    return null;
  }

  return `/api/bot${queue.currentStreamUrl}`;
}

function parsePlaybackSnapshot(value: string): BotPlaybackSnapshotEvent | null {
  try {
    const data: unknown = JSON.parse(value);

    if (!data || typeof data !== "object") {
      return null;
    }

    const snapshot = data as Partial<BotPlaybackSnapshotEvent>;
    const validStatus = snapshot.status === "idle" || snapshot.status === "buffering" || snapshot.status === "playing" || snapshot.status === "paused";
    const validLoop = snapshot.loop === "off" || snapshot.loop === "song" || snapshot.loop === "queue";

    if (
      typeof snapshot.guildId !== "string" ||
      typeof snapshot.epoch !== "number" ||
      !Number.isSafeInteger(snapshot.epoch) ||
      snapshot.epoch < 0 ||
      typeof snapshot.revision !== "number" ||
      !Number.isSafeInteger(snapshot.revision) ||
      snapshot.revision < 0 ||
      typeof snapshot.updatedAt !== "string" ||
      (snapshot.voiceChannelId !== null && typeof snapshot.voiceChannelId !== "string") ||
      !validStatus ||
      !validLoop ||
      !Array.isArray(snapshot.songs) ||
      !isSong(snapshot.currentSong)
    ) {
      return null;
    }

    return snapshot.songs.every(isSong) ? snapshot as BotPlaybackSnapshotEvent : null;
  } catch {
    return null;
  }
}

function isSong(value: unknown): value is Song | null {
  if (value === null) {
    return true;
  }

  if (!value || typeof value !== "object") {
    return false;
  }

  const song = value as Partial<Song>;
  return typeof song.duration === "string" && typeof song.requester === "string" && typeof song.title === "string" && typeof song.url === "string" && (song.thumbnailUrl === undefined || typeof song.thumbnailUrl === "string");
}
