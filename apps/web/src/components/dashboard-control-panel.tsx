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
import { ChevronUpIcon, SearchIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
  const [mode, setMode] = useState<"queue" | "mixer">("queue");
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

  useEffect(() => {
    setMixer(null);
    setMode("queue");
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
      setCurrentSong(snapshot.currentSong);
      setQueuedSongs(snapshot.songs);
      setLoop(snapshot.loop);
      setMixer(snapshot.mixer);
      setPlaybackState(snapshot.mixer ? snapshot.mixer.status : snapshot.status);
      setErrorMessage(null);
      setStatusMessage(snapshot.currentSong ? t("status.queueLoaded") : snapshot.mixer ? t("mixer.title") : t("status.noTrack"));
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
        syncBrowserPlay(data.data);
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
        {!isBrowserPlayback && selectedGuildId && <MixerPanel key={selectedGuildId} guildId={selectedGuildId} channelId={selectedChannelId} mixer={mixer} mode={mode} onMode={setMode} />}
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
    <Card className="neon-cyan-border min-w-0">
      <CardContent>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.52fr)] xl:items-start">
        <div className="min-w-0">
          <div className="grid gap-3 md:grid-cols-2">
            <Field>
              <FieldLabel>{t("guildLabel")}</FieldLabel>
              <Select onValueChange={onGuildChange} value={selectedGuildId}>
                <SelectTrigger className="w-full"><SelectValue placeholder={t("guildPlaceholder")} /></SelectTrigger>
                <SelectContent>
                  {guilds.map((guild) => (
                    <SelectItem key={guild.id} value={guild.id}>{guild.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field>
              <FieldLabel>{t("channelLabel")}</FieldLabel>
              <Select disabled={!selectedGuildId || channels.length === 0} onValueChange={onChannelChange} value={selectedChannelId}>
                <SelectTrigger className="w-full"><SelectValue placeholder={t("channelPlaceholder")} /></SelectTrigger>
                <SelectContent>
                  {channels.map((channel) => (
                    <SelectItem key={channel.id} value={channel.id}>{channel.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </div>

        <div className="min-w-0 rounded-lg border bg-muted/20 p-3">
          <div className="mb-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="text-sm font-medium">{t("playbackTargetTitle")}</p>
              <p className="hidden truncate text-xs text-muted-foreground md:block">{t("playbackTargetCopy")}</p>
            </div>
            <ToggleGroup aria-label={t("playbackTargetTitle")} className="grid w-full grid-cols-2" onValueChange={(value) => { if (value) onPlaybackTargetChange(value as PlaybackTarget); }} type="single" value={playbackTarget} variant="outline">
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
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm font-medium">{t("loopTitle")}</p>
            <p className="hidden truncate text-xs text-muted-foreground md:block">{t("loopCopy")}</p>
          </div>
          <ToggleGroup aria-label={t("loopTitle")} className="grid w-full grid-cols-3" disabled={!canUseQueueCommands} onValueChange={(value) => { if (value) onLoopChange(value as LoopMode); }} type="single" value={loop} variant="outline">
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

      <Alert aria-live="polite" className="mt-3">
        <AlertDescription className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 break-words" role={errorMessage ? "alert" : undefined}>
          {errorMessage ?? statusMessage}
        </p>
        <p className="shrink-0 truncate font-mono text-xs text-muted-foreground">
          guild:{selectedGuild?.name ?? t("noGuild")} // {playbackTarget === "browser" ? "browser:local" : `voice:${selectedChannel?.name ?? t("noChannel")}`}
        </p>
        </AlertDescription>
      </Alert>
      </CardContent>
    </Card>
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
  const footerClassName = `fixed inset-x-0 bottom-0 z-50 border-t bg-card/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur transition-[max-height] duration-300 ${isQueueExpanded ? "max-h-[82vh] overflow-hidden" : "max-h-44 overflow-hidden"}`;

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
    <Button
      aria-expanded={isQueueExpanded}
      aria-label={isQueueExpanded ? t("queueDrawerClose") : t("queueDrawerToggle")}
      className="absolute right-4 top-3 z-10"
      onClick={onToggleQueueExpanded}
      size="icon-lg"
      type="button"
      variant="secondary"
    >
      <span className="sr-only">{isQueueExpanded ? t("queueDrawerClose") : t("queueDrawerToggle")}</span>
      <ChevronUpIcon aria-hidden="true" className={`transition-transform ${isQueueExpanded ? "rotate-180" : ""}`} />
      <Badge className="absolute -bottom-2 -right-2 min-w-5 justify-center px-1" variant="outline">{queuedSongs.length}</Badge>
    </Button>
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
    <aside aria-label={t("nowPlaying")} aria-live="polite" className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex min-h-10 min-w-0 items-center rounded-lg border bg-background px-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Equalizer active={playbackState === "playing" && hasTrack} />
          <div className="min-w-0">
            <p className="font-mono text-xs leading-none text-secondary">{t("nowPlaying")}</p>
            <h3 className="mt-1 truncate text-xs font-medium leading-tight">{currentSong?.title ?? t("playerEmpty")}</h3>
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
    <section className={`min-h-0 overflow-hidden rounded-xl border bg-background transition-[opacity,transform] delay-75 duration-300 ${isQueueExpanded ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"}`} aria-label={t("queueDrawerTitle")}>
      <div className="flex items-center justify-between gap-3 border-b px-3 py-2">
        <h2 className="text-sm font-medium">{t("queueDrawerTitle")}</h2>
        <Badge variant="secondary">{t("queueCount", { count: queuedSongs.length })}</Badge>
      </div>
      {queuedSongs.length === 0 ? (
        <p className="px-3 py-6 text-sm text-muted-foreground">{t("queueEmpty")}</p>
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
    <li className="grid gap-2 border-b px-2 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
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
          <h3 className="mt-1 truncate text-sm font-medium">{song.title}</h3>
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
    <div className="flex h-6 items-end gap-1" aria-hidden="true">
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

function MixerPanel({ guildId, channelId, mixer, mode, onMode }: { guildId: string; channelId: string; mixer: MixerState | null; mode: "queue" | "mixer"; onMode: (value: "queue" | "mixer") => void }) {
  const t = useTranslations("dashboard.control.mixer");
  const [queries, setQueries] = useState(["", ""]);
  const [addQuery, setAddQuery] = useState("");
  const [volume, setVolume] = useState(100);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const sessionId = mixer?.id ?? "";
  const previousSessionId = useRef("");
  useEffect(() => {
    if (sessionId && sessionId !== previousSessionId.current) onMode("mixer");
    previousSessionId.current = sessionId;
  }, [sessionId, onMode]);
  async function command(name: string, data: Record<string, unknown>) {
    if (name !== "volume") setBusy(true);
    setError("");
    try {
      await fetchJson<{ ok: true; message: string }>(`/api/bot/commands/mixer-${name}`, {
        method: "POST",
        body: JSON.stringify({ guildId, ...data }),
      });
      if (name === "add") setQueries((old) => ["", ...old.slice(1)]);
      return true;
    }
    catch (reason) { setError(getErrorMessage(reason)); return false; }
    finally { if (name !== "volume") setBusy(false); if (name === "start") setStarting(false); }
  }
  const tracks = mixer?.tracks ?? [];
  return (
    <Card>
      <CardContent className="grid gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">{t("title")}</h2>
            <p className="text-xs text-muted-foreground">{t("copy")}</p>
          </div>
          <ToggleGroup
            aria-label={t("title")}
            type="single"
            value={mode}
            variant="outline"
            onValueChange={(value) => {
              if (value) onMode(value as "queue" | "mixer");
            }}
          >
            <ToggleGroupItem value="queue">{t("queue")}</ToggleGroupItem>
            <ToggleGroupItem value="mixer">{t("mixer")}</ToggleGroupItem>
          </ToggleGroup>
        </div>
        {mode === "mixer" && (
          <>
            {!mixer && !starting ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  {queries.map((query, index) => (
                    <div className="flex gap-2" key={index}>
                      <Input
                        aria-label={t("query", { number: index + 1 })}
                        placeholder={t("queryPlaceholder")}
                        value={query}
                        onChange={(event) => setQueries((old) => old.map((item, i) => i === index ? event.target.value : item))}
                      />
                      {queries.length > 2 && (
                        <Button
                          aria-label={t("removeSource")}
                          variant="outline"
                          onClick={() => setQueries((old) => old.filter((_, i) => i !== index))}
                        >
                          {t("removeSource")}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="outline" disabled={queries.length >= 4} onClick={() => setQueries((old) => [...old, ""])}>
                    {t("addSource")}
                  </Button>
                  <label className="flex items-center gap-2 text-sm">
                    {t("volume")}
                    <input aria-label={t("volume")} type="range" min="0" max="100" value={volume} onChange={(event) => setVolume(Number(event.target.value))} />
                    {volume}%
                  </label>
                  <Button
                    disabled={busy || !channelId || queries.some((query) => !query.trim())}
                    onClick={() => { setStarting(true); void command("start", {
                      voiceChannelId: channelId,
                      tracks: queries.map((query) => ({ query: query.trim(), volume })),
                    }); }}
                  >
                    {t("start")}
                  </Button>
                </div>
              </>
            ) : (
              <>
                {starting && !mixer && <p className="text-sm text-muted-foreground">{t("start")}</p>}
                <div className="grid gap-3">
                  {tracks.map((track) => (
                    <MixerTrackRow key={`${sessionId}:${track.id}`} track={track} sessionId={sessionId} onCommand={command} busy={busy} t={t} />
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Input
                    aria-label={t("query", { number: tracks.length + 1 })}
                    placeholder={t("queryPlaceholder")}
                    value={addQuery}
                    onChange={(event) => setAddQuery(event.target.value)}
                  />
                  <Button variant="outline" disabled={busy || !mixer || tracks.length >= 4 || !addQuery.trim()} onClick={() => void command("add", { sessionId, query: addQuery.trim(), volume }).then((ok) => { if (ok) setAddQuery(""); })}>
                    {t("add")}
                  </Button>
                  <Button variant="destructive" disabled={!sessionId} onClick={() => void command("stop", { sessionId })}>
                    {t("stop")}
                  </Button>
                  {mixer && <Button variant="outline" disabled={busy} onClick={() => void command(mixer.status === "paused" ? "resume" : "pause", { sessionId })}>{mixer.status === "paused" ? t("resume") : t("pause")}</Button>}
                </div>
              </>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </>
        )}
      </CardContent>
    </Card>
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
  return (
    <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <p className="truncate font-medium">{track.song.title}</p>
        <p className="text-xs text-muted-foreground">{track.status}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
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
        <span className="w-10 text-right text-sm">{value}%</span>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void onCommand("mute", { sessionId, trackId: track.id, muted: !track.muted })}>
          {track.muted ? t("unmute") : t("mute")}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void onCommand(track.status === "paused" ? "resume" : "pause", { sessionId, trackId: track.id })}>
          {track.status === "paused" ? t("resume") : t("pause")}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void onCommand("remove", { sessionId, trackId: track.id })}>
          {t("remove")}
        </Button>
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
