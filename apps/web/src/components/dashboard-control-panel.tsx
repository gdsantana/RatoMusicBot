"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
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
  MixerState,
  MixerTrack,
  PlaybackTarget,
  Song,
} from "@/types/bot-api";
import type { PlaylistItem } from "@/types/playlists";
import { ChevronUpIcon, MusicIcon, PauseIcon, PlayIcon, PlusIcon, SearchIcon, Trash2Icon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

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
  const [mixer, setMixer] = useState<MixerState | null>(null);
  const [playbackTarget, setPlaybackTarget] = useState<PlaybackTarget>("discord");
  const [isQueueExpanded, setIsQueueExpanded] = useState(false);
  const [browserSessionId] = useState(() => crypto.randomUUID());
  const [browserAudioUrl, setBrowserAudioUrl] = useState<string | null>(null);
  const [playbackState, setPlaybackState] = useState<PlaybackState>("idle");
  const [statusMessage, setStatusMessage] = useState(t("status.idle"));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const browserTelemetry = useRef(new Map<string, { proof: string; sent: Set<string> }>());
  const playbackEventEpochRef = useRef(0);
  const queueVersion = useRef(0);

  useEffect(() => {
    setMixer(null);
  }, [selectedGuildId]);

  const selectedGuild = guilds.find((guild) => guild.id === selectedGuildId) ?? null;
  const selectedChannel = channels.find((channel) => channel.id === selectedChannelId) ?? null;
  const isBrowserPlayback = playbackTarget === "browser";
  const commandBusy = isPending || playbackState === "loading";
  const hasBrowserQueue = Boolean(currentSong || queuedSongs.length > 0);
  const canControl = (isBrowserPlayback || Boolean(selectedGuildId && selectedChannelId)) && !commandBusy;
  const canUseQueueCommands = (isBrowserPlayback ? hasBrowserQueue : Boolean(selectedGuildId)) && !commandBusy;

  const reportBrowserEvent = useCallback((url: string, code: string) => {
    const playRequestId = new URL(url, window.location.origin).searchParams.get("play");
    if (!playRequestId) return;
    const telemetry = browserTelemetry.current.get(playRequestId);
    if (!telemetry || telemetry.sent.has(code)) return;
    telemetry.sent.add(code);
    void fetch("/api/logs/browser", {
      method: "POST",
      body: JSON.stringify({ playRequestId, proof: telemetry.proof, code }),
      headers: { "Content-Type": "application/json" },
      keepalive: true,
    }).then((response) => {
      if (!response.ok) telemetry.sent.delete(code);
    }).catch(() => telemetry.sent.delete(code));
  }, []);

  useEffect(() => {
    if (!browserAudioUrl || !isBrowserPlayback) {
      return;
    }

    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    let active = true;
    audio.play().then(() => {
      if (!active) return;
      setPlaybackState("playing");
      setStatusMessage(t("status.browserPlaying"));
    }).catch((error) => {
      if (!active || error?.name === "AbortError") return;
      const blocked = error?.name === "NotAllowedError";
      if (blocked || !audio.error) reportBrowserEvent(browserAudioUrl, blocked ? "AUTOPLAY_BLOCKED" : "MEDIA_PLAY_ERROR");
      setPlaybackState(blocked ? "paused" : "error");
      setErrorMessage(getErrorMessage(error));
      setStatusMessage(t(blocked ? "status.browserAutoplayBlocked" : "status.browserStreamFailed"));
    });
    return () => { active = false; };
  }, [browserAudioUrl, isBrowserPlayback, reportBrowserEvent, t]);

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
      syncQueue(snapshot, snapshot.status);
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

        const version = queueVersion.current;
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

        if (queueData?.ok && version === queueVersion.current) {
          syncQueue(queueData.data);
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

  async function refreshQueue(epoch: number) {
    if (epoch !== playbackEventEpochRef.current) return;
    if (isBrowserPlayback) {
      const queueData = await fetchJson<BotBrowserQueueResponse>(`/api/bot/browser/${browserSessionId}/queue`).catch(() => null);

      if (queueData?.ok) {
        syncBrowserQueue(queueData.data);
        setPlaybackState("playing");
      } else {
        setCurrentSong(null);
        setQueuedSongs([]);
        setBrowserAudioUrl(null);
        setPlaybackState("playing");
      }

      return;
    }

    if (!selectedGuildId) {
      return;
    }

    const version = ++queueVersion.current;
    try {
      const queueData = await fetchJson<BotQueueResponse>(`/api/bot/guilds/${selectedGuildId}/queue`);
      if (epoch === playbackEventEpochRef.current && version === queueVersion.current) {
        syncQueue(queueData.data);
      }
    } catch (error) {
      if (epoch === playbackEventEpochRef.current && version === queueVersion.current) throw error;
    }
  }

  function syncQueue(data: BotQueueResponse["data"], status?: PlaybackState) {
    // A slower HTTP response must not overwrite a newer playback event.
    queueVersion.current += 1;
    const active = data.mixer ?? null;
    const song = active?.tracks.length
      ? { ...active.tracks[0].song, mix: active.tracks.map(({ song, volume, muted }) => ({ song, volume, muted })) }
      : data.currentSong;
    setCurrentSong(song);
    setQueuedSongs(data.songs);
    setLoop(data.loop);
    setMixer(active);
    setPlaybackState(active?.status ?? status ?? (song ? "playing" : "idle"));
    setErrorMessage(null);
    setStatusMessage(song ? t("status.queueLoaded") : t("status.noTrack"));
  }

  function syncBrowserPlay(data: BotBrowserPlayResponse["data"]) {
    if (data.telemetry) {
      browserTelemetry.current.set(data.telemetry.playRequestId, { proof: data.telemetry.proof, sent: new Set() });
    }
    syncBrowserQueue(data.queue);
  }

  function syncBrowserQueue(queue: BotBrowserQueue) {
    setCurrentSong(queue.currentSong);
    setQueuedSongs(queue.songs);
    setLoop(queue.loop);
    setBrowserAudioUrl(getBrowserStreamUrl(queue));
  }

  function handlePlay() {
    const epoch = playbackEventEpochRef.current;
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
        syncBrowserPlay(data.data);
      } else {
        await fetchJson<BotCommandResponse>("/api/bot/commands/play", {
          body: JSON.stringify({ guildId: selectedGuildId, link: youtubeLink.trim(), voiceChannelId: selectedChannelId }),
          method: "POST",
        });
      }

      setYoutubeLink("");
      setStatusMessage(isBrowserPlayback ? t("status.browserPlaying") : t("status.playing"));
      await refreshQueue(epoch);
    });
  }

  function handlePlaylistItemCommand(item: PlaylistItem, action: "play" | "queue") {
    const epoch = playbackEventEpochRef.current;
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
        syncBrowserPlay(data.data);
      } else {
        await fetchJson<BotCommandResponse>("/api/bot/commands/play", {
          body: JSON.stringify({ guildId: selectedGuildId, link: item.youtubeUrl, voiceChannelId: selectedChannelId }),
          method: "POST",
        });
      }

      await refreshQueue(epoch);
    });
  }

  function handlePlayAlong(source: { query: string } | { queueIndex: number }) {
    const epoch = playbackEventEpochRef.current;
    runCommand(async () => {
      if (mixer) {
        await fetchJson<BotCommandResponse>("/api/bot/commands/mixer-add", {
          method: "POST",
          body: JSON.stringify({ guildId: selectedGuildId, sessionId: mixer.id, ...source }),
        });
      } else if ("query" in source) {
        await fetchJson<BotCommandResponse>("/api/bot/commands/mixer-start", {
          method: "POST",
          body: JSON.stringify({ guildId: selectedGuildId, voiceChannelId: selectedChannelId, tracks: [{ query: source.query, volume: 100 }] }),
        });
      }
      await refreshQueue(epoch);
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
    <section className="grid h-full grid-rows-[minmax(0,1fr)_auto]" aria-label={t("aria")}>
      <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-2 p-2 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] lg:grid-rows-1 lg:gap-3 lg:px-4 lg:py-3">
        <div className="flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto overscroll-contain">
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
            canPlayAlong={!isBrowserPlayback}
            onPlayAlong={(item) => handlePlayAlong({ query: item.youtubeUrl })}
          />
        </div>

        <aside className="group/sidebar flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
          <label className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm has-focus-visible:ring-2 has-focus-visible:ring-inset has-focus-visible:ring-ring lg:hidden">
            <input type="checkbox" className="peer sr-only" aria-controls="playback-sidebar" />
            {t("mixer.title")} / {t("queueCount", { count: queuedSongs.length })}
            <ChevronUpIcon aria-hidden="true" className="size-4 peer-checked:rotate-180" />
          </label>
          <Tabs.Root
            id="playback-sidebar"
            className="hidden min-h-0 flex-col group-has-checked/sidebar:flex max-lg:h-[min(35dvh,calc(100dvh-18rem))] max-lg:min-h-20 lg:flex lg:flex-1"
            value={isQueueExpanded ? "queue" : "mixer"}
            onValueChange={(value) => setIsQueueExpanded(value === "queue")}
          >
            <Tabs.List aria-label={t("playbackControls")} className="grid shrink-0 grid-cols-2 border-b text-xs xl:text-sm">
              <Tabs.Trigger className="min-h-10 border-b-2 border-transparent px-1 hover:bg-muted data-[state=active]:border-primary data-[state=active]:text-primary" value="mixer">
                {t("mixer.title")}
              </Tabs.Trigger>
              <Tabs.Trigger className="min-h-10 border-b-2 border-transparent px-1 hover:bg-muted data-[state=active]:border-secondary data-[state=active]:text-secondary" value="queue">
                {t("queueDrawerTitle")} ({queuedSongs.length})
              </Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content forceMount value="mixer" className="min-h-0 flex-1 overflow-y-auto overscroll-contain data-[state=inactive]:hidden">
              {!isBrowserPlayback && selectedGuildId ? (
                <MixerPanel key={selectedGuildId} guildId={selectedGuildId} mixer={mixer} />
              ) : (
                <p className="p-3 text-sm text-muted-foreground">{t("emptyCopy")}</p>
              )}
            </Tabs.Content>
            <Tabs.Content value="queue" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <QueueDrawer
                canUseQueueCommands={canUseQueueCommands}
                canPromoteQueueItem={!isBrowserPlayback && Boolean(mixer)}
                commandBusy={commandBusy}
                onMoveQueueItem={handleQueueMove}
                onPlayQueueItemNow={handleQueuePlayNow}
                onPlayQueueItemAlong={(index) => handlePlayAlong({ queueIndex: index })}
                onRemoveQueueItem={handleQueueRemove}
                queuedSongs={queuedSongs}
                t={t}
              />
            </Tabs.Content>
          </Tabs.Root>
        </aside>
      </div>

      <footer className="grid min-w-0 items-center gap-2 border-t bg-card/95 px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:px-4" aria-label={t("footerAria")}>
        <FooterYoutubeInput
          canControl={canControl}
          commandBusy={commandBusy}
          isPending={isPending}
          onSubmitTrack={handlePlay}
          t={t}
          youtubeLink={youtubeLink}
          onYoutubeLinkChange={setYoutubeLink}
        />
        <FloatingPlayer
          canUseQueueCommands={canUseQueueCommands}
          commandBusy={commandBusy}
          currentSong={currentSong}
          onPause={() => handleSimpleCommand("pause", "paused", t("status.pausing"))}
          onPlay={() => handleSimpleCommand("resume", "playing", t("status.resuming"))}
          onSkip={() => handleSimpleCommand("skip", "playing", t("status.skipping"))}
          onStop={() => handleSimpleCommand("stop", "stopped", t("status.stopping"))}
          playbackState={playbackState}
          t={t}
        />
      </footer>
      <audio
        className="hidden"
        onEnded={handleBrowserEnded}
        onPlaying={(event) => {
          if (isBrowserPlayback && browserAudioUrl && event.currentTarget.currentSrc === new URL(browserAudioUrl, window.location.origin).href) {
            reportBrowserEvent(browserAudioUrl, "PLAYBACK_STARTED");
          }
        }}
        onError={(event) => {
          const code = event.currentTarget.error?.code;
          if (!isBrowserPlayback || !browserAudioUrl || !code || code === 1) return;
          if (event.currentTarget.currentSrc !== new URL(browserAudioUrl, window.location.origin).href) return;
          reportBrowserEvent(browserAudioUrl, code === 2 ? "MEDIA_NETWORK_ERROR" : code === 3 ? "MEDIA_DECODE_ERROR" : "MEDIA_UNSUPPORTED");
          setPlaybackState("error");
          setErrorMessage(t("status.browserStreamFailed"));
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
    <Card className="neon-cyan-border min-w-0 shrink-0 py-2">
      <CardContent className="px-3">
        <div className="grid grid-cols-2 items-end gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
          <Field className="min-w-0 gap-1">
            <FieldLabel className="text-xs">{t("guildLabel")}</FieldLabel>
            <Select onValueChange={onGuildChange} value={selectedGuildId}>
              <SelectTrigger className="w-full"><SelectValue placeholder={t("guildPlaceholder")} /></SelectTrigger>
              <SelectContent>
                {guilds.map((guild) => (
                  <SelectItem key={guild.id} value={guild.id}>{guild.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field className="min-w-0 gap-1">
            <FieldLabel className="text-xs">{t("channelLabel")}</FieldLabel>
            <Select disabled={!selectedGuildId || channels.length === 0} onValueChange={onChannelChange} value={selectedChannelId}>
              <SelectTrigger className="w-full"><SelectValue placeholder={t("channelPlaceholder")} /></SelectTrigger>
              <SelectContent>
                {channels.map((channel) => (
                  <SelectItem key={channel.id} value={channel.id}>{channel.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium" title={t("playbackTargetCopy")}>{t("playbackTargetTitle")}</p>
            <ToggleGroup aria-label={t("playbackTargetTitle")} spacing={0} className="grid w-full grid-cols-2 *:min-w-0 *:px-1 *:text-xs md:*:px-2" onValueChange={(value) => { if (value) onPlaybackTargetChange(value as PlaybackTarget); }} type="single" value={playbackTarget} variant="outline">
              {playbackTargets.map((target) => (
                <ToggleGroupItem
                  key={target}
                  value={target}
                >
                  {t(`playbackTarget.${target}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium" title={t("loopCopy")}>{t("loopTitle")}</p>
            <ToggleGroup aria-label={t("loopTitle")} spacing={0} className="grid w-full grid-cols-3 *:min-w-0 *:px-0.5 *:text-xs md:*:px-2" disabled={!canUseQueueCommands} onValueChange={(value) => { if (value) onLoopChange(value as LoopMode); }} type="single" value={loop} variant="outline">
              {loopModes.map((mode) => (
                <ToggleGroupItem
                  key={mode}
                  value={mode}
                >
                  {getLoopLabel(mode, t)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>

        <Alert aria-live="polite" className="mt-1 border-0 bg-transparent p-0">
          <AlertDescription className="flex min-w-0 items-center justify-between gap-2 text-xs [&_p:not(:last-child)]:mb-0">
            <p className="min-w-0 break-words" role={errorMessage ? "alert" : undefined}>
              {errorMessage ?? statusMessage}
            </p>
            <p className="hidden max-w-1/2 truncate font-mono text-xs text-muted-foreground sm:block">
              guild:{selectedGuild?.name ?? t("noGuild")} // {playbackTarget === "browser" ? "browser:local" : `voice:${selectedChannel?.name ?? t("noChannel")}`}
            </p>
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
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
    <form className="min-w-0 self-center" onSubmit={(event) => { event.preventDefault(); onSubmitTrack(); }}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="relative">
          <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            id="youtube-footer-link"
            aria-label={t("youtubeLabel")}
            onChange={(event) => onYoutubeLinkChange(event.target.value)}
            placeholder={t("youtubePlaceholder")}
            type="url"
            value={youtubeLink}
          />
        </div>
        <Button className="whitespace-nowrap" disabled={!canControl || !youtubeLink.trim()} type="submit">
          {isPending || commandBusy ? t("buttons.loading") : t("buttons.addTrack")}
        </Button>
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
    <aside aria-label={t("nowPlaying")} aria-live="polite" className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1 sm:gap-2">
      <div className="flex min-h-10 min-w-0 items-center rounded-lg border bg-background px-1.5 sm:px-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Equalizer active={playbackState === "playing" && hasTrack} />
          <div className="min-w-0">
            <p className="truncate font-mono text-xs leading-none text-secondary">{t("nowPlaying")}</p>
            <h3 className="mt-1 truncate text-xs font-medium leading-tight">{currentSong?.mix?.length ? currentSong.mix.map((track) => track.song.title).join(" · ") : currentSong?.title ?? t("playerEmpty")}</h3>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1 sm:gap-2" role="group" aria-label={t("playbackControls")}>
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
  canPromoteQueueItem,
  commandBusy,
  onMoveQueueItem,
  onPlayQueueItemNow,
  onPlayQueueItemAlong,
  onRemoveQueueItem,
  queuedSongs,
  t,
}: {
  canUseQueueCommands: boolean;
  canPromoteQueueItem: boolean;
  commandBusy: boolean;
  onMoveQueueItem: (fromIndex: number, toIndex: number) => void;
  onPlayQueueItemNow: (index: number) => void;
  onPlayQueueItemAlong: (index: number) => void;
  onRemoveQueueItem: (index: number) => void;
  queuedSongs: Song[];
  t: DashboardTranslations;
}) {
  return (
    <section aria-label={t("queueDrawerTitle")}>
      {queuedSongs.length === 0 ? (
        <p className="px-3 py-6 text-sm text-muted-foreground">{t("queueEmpty")}</p>
      ) : (
        <ol className="grid gap-2 p-2">
          {queuedSongs.map((song, index) => (
            <QueueSongRow
              canUseQueueCommands={canUseQueueCommands}
              canPromoteQueueItem={canPromoteQueueItem}
              commandBusy={commandBusy}
              index={index}
              isLast={index === queuedSongs.length - 1}
              key={`${song.url}-${index}`}
              onMoveQueueItem={onMoveQueueItem}
              onPlayQueueItemNow={onPlayQueueItemNow}
              onPlayQueueItemAlong={onPlayQueueItemAlong}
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
  canPromoteQueueItem,
  commandBusy,
  index,
  isLast,
  onMoveQueueItem,
  onPlayQueueItemNow,
  onPlayQueueItemAlong,
  onRemoveQueueItem,
  song,
  t,
}: {
  canUseQueueCommands: boolean;
  canPromoteQueueItem: boolean;
  commandBusy: boolean;
  index: number;
  isLast: boolean;
  onMoveQueueItem: (fromIndex: number, toIndex: number) => void;
  onPlayQueueItemNow: (index: number) => void;
  onPlayQueueItemAlong: (index: number) => void;
  onRemoveQueueItem: (index: number) => void;
  song: Song;
  t: DashboardTranslations;
}) {
  const controlsDisabled = !canUseQueueCommands || commandBusy;

  return (
    <li className="grid min-w-0 gap-2 rounded-lg border bg-background p-2">
      <div className="grid min-w-0 grid-cols-[72px_minmax(0,1fr)] items-center gap-3">
        <div className="relative h-12 w-[72px] overflow-hidden rounded-md border bg-muted">
          {song.thumbnailUrl ? (
            <img
              alt={t("thumbnailAlt", { title: song.title })}
              className="h-full w-full -outline-offset-1 object-cover outline outline-1 outline-white/10"
              loading="lazy"
              src={song.thumbnailUrl}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-secondary">
              <PlaybackIcon type="play" />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <p className="font-mono text-xs text-secondary">#{index + 1} // {song.duration}</p>
          <h3 className="mt-1 line-clamp-2 break-words text-sm font-medium">{song.mix?.length ? song.mix.map((track) => track.song.title).join(" · ") : song.title}</h3>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-1.5">
        {canPromoteQueueItem ? <QueueActionButton disabled={controlsDisabled} label={t("queueAddToMixer")} onClick={() => onPlayQueueItemAlong(index)}>＋</QueueActionButton> : null}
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
    <Button
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      size="icon"
      title={label}
      type="button"
      variant="outline"
    >
      {children}
    </Button>
  );
}

function PlayerIconButton({ disabled, icon, label, onClick, secondary = false }: { disabled: boolean; icon: "pause" | "play" | "skip" | "stop"; label: string; onClick: () => void; secondary?: boolean }) {
  return (
    <Button
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      size="icon"
      title={label}
      type="button"
      variant={secondary ? "secondary" : "default"}
    >
      <PlaybackIcon type={icon} />
    </Button>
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
    <div className="hidden h-6 items-end gap-1 sm:flex" aria-hidden="true">
      {bars.map((height, index) => (
        <span
          className={`equalizer-bar w-1.5 rounded-sm bg-secondary ${active ? "equalizer-bar-active" : "opacity-35"}`}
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

  const url = `/api/bot${queue.currentStreamUrl}`;
  return queue.currentPlayRequestId ? `${url}?play=${encodeURIComponent(queue.currentPlayRequestId)}` : url;
}

function parsePlaybackSnapshot(value: string): BotPlaybackSnapshotEvent | null {
  try {
    const data: unknown = JSON.parse(value);

    if (!data || typeof data !== "object") {
      return null;
    }

    const snapshot = data as Partial<BotPlaybackSnapshotEvent>;
    snapshot.mode ??= "queue";
    snapshot.mixer ??= null;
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
      (snapshot.mode !== "queue" && snapshot.mode !== "mixer") ||
      (snapshot.mixer !== null && !isMixer(snapshot.mixer)) ||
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

function isMixer(value: unknown): value is MixerState {
  if (!value || typeof value !== "object") return false;
  const mixer = value as Partial<MixerState>;
  return typeof mixer.id === "string" && ["buffering", "playing", "paused"].includes(mixer.status ?? "") && Array.isArray(mixer.tracks) && mixer.tracks.every((track) => {
    const item = track as Partial<MixerTrack>;
    return typeof item.id === "string" && isSong(item.song) && typeof item.muted === "boolean" && typeof item.volume === "number" && item.volume >= 0 && item.volume <= 100 && ["buffering", "playing", "paused", "ended", "error"].includes(item.status ?? "");
  });
}

function MixerPanel({ guildId, mixer }: { guildId: string; mixer: MixerState | null }) {
  const t = useTranslations("dashboard.control.mixer");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tracks = mixer?.tracks ?? [];
  const sessionId = mixer?.id ?? "";

  async function command(name: string, data: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      await fetchJson<{ ok: true; message: string }>(`/api/bot/commands/mixer-${name}`, {
        method: "POST",
        body: JSON.stringify({ guildId, ...data }),
      });
      return true;
    } catch (reason) {
      setError(getErrorMessage(reason));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    const cleanQuery = query.trim();
    if (!cleanQuery || busy || tracks.length >= 4 || !mixer) return;
    void command("add", { sessionId, query: cleanQuery, volume: 100 })
      .then((ok) => { if (ok) setQuery(""); });
  }

  if (!mixer) return <p className="p-3 text-sm text-muted-foreground">{t("copy")}</p>;

  return (
    <div className="grid grid-cols-1 gap-2 p-2">
      <p className="text-xs text-muted-foreground">{t("copy")}</p>
      {tracks.map((track) => (
        <MixerTrackRow key={`${sessionId}:${track.id}`} track={track} sessionId={sessionId} onCommand={command} busy={busy} t={t} />
      ))}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Input className="text-sm" aria-label={t("query", { number: tracks.length + 1 })} placeholder={t("queryPlaceholder")} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") submit(); }} />
        <Button size="icon" variant="outline" aria-label={t("add")} title={t("add")} disabled={busy || tracks.length >= 4 || !query.trim() || !mixer} onClick={submit}>
          <PlusIcon aria-hidden="true" />
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function MixerTrackRow({ track, sessionId, onCommand, busy, t }: { track: MixerTrack; sessionId: string; onCommand: (name: string, data: Record<string, unknown>) => Promise<boolean>; busy: boolean; t: ReturnType<typeof useTranslations> }) {
  const [value, setValue] = useState(track.volume);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef(false);
  const latest = useRef<number | null>(null);
  const send = async (volume: number) => {
    latest.current = volume;
    if (pending.current) return;
    pending.current = true;
    while (latest.current !== null) {
      const next = latest.current;
      latest.current = null;
      if (!await onCommand("volume", { sessionId, trackId: track.id, volume: next })) {
        latest.current = null;
        setValue(track.volume);
        break;
      }
    }
    pending.current = false;
  };
  useEffect(() => { if (!timer.current) setValue(track.volume); }, [track.volume]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const muteLabel = track.muted ? t("unmute") : t("mute");
  const pauseLabel = track.status === "paused" ? t("resume") : t("pause");

  return (
    <div role="group" aria-label={track.song.title} className="grid min-w-0 gap-2 rounded-lg border bg-background p-2">
      <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[80px_minmax(0,1fr)]">
        <div className="grid h-12 place-items-center overflow-hidden rounded-md bg-muted sm:h-14">
          {track.song.thumbnailUrl ? (
            <img className="h-full w-full -outline-offset-1 object-cover outline outline-1 outline-white/10" src={track.song.thumbnailUrl} alt="" loading="lazy" />
          ) : (
            <MusicIcon className="size-5 text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0">
          <p className="line-clamp-2 break-words text-sm font-medium leading-5" title={track.song.title}>{track.song.title}</p>
          <p className="text-xs text-muted-foreground">{track.status}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-32 flex-1 items-center gap-2">
          <input
            className="min-w-0 flex-1"
            aria-label={t("trackVolume", { title: track.song.title })}
            type="range"
            min="0"
            max="100"
            value={value}
            disabled={busy}
            onChange={(event) => {
              const next = Number(event.target.value);
              setValue(next);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(() => { timer.current = null; send(next); }, 250);
            }}
            onPointerUp={(event) => {
              if (timer.current) clearTimeout(timer.current);
              timer.current = null;
              send(Number(event.currentTarget.value));
            }}
          />
          <span className="w-9 text-right text-xs tabular-nums">{value}%</span>
        </div>
        <div className="ml-auto flex gap-1.5">
          <Button size="icon" variant="outline" aria-label={muteLabel} title={muteLabel} disabled={busy} onClick={() => void onCommand("mute", { sessionId, trackId: track.id, muted: !track.muted })}>
            {track.muted ? <Volume2Icon aria-hidden="true" /> : <VolumeXIcon aria-hidden="true" />}
          </Button>
          <Button size="icon" variant="outline" aria-label={pauseLabel} title={pauseLabel} disabled={busy} onClick={() => void onCommand(track.status === "paused" ? "resume" : "pause", { sessionId, trackId: track.id })}>
            {track.status === "paused" ? <PlayIcon aria-hidden="true" /> : <PauseIcon aria-hidden="true" />}
          </Button>
          <Button size="icon" variant="destructive" aria-label={t("remove")} title={t("remove")} disabled={busy} onClick={() => void onCommand("remove", { sessionId, trackId: track.id })}>
            <Trash2Icon aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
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
