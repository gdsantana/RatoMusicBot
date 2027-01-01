"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import ratLogo from "../../rato branco enhanced.png";
import { BotStatusCard } from "@/components/bot-status-card";
import { PlaylistExplorer } from "@/components/playlists/playlist-explorer";
import type {
  BotBrowserPlayResponse,
  BotBrowserQueue,
  BotBrowserQueueActionResponse,
  BotBrowserQueueResponse,
  BotCommandResponse,
  BotGuild,
  BotGuildsResponse,
  BotPlaybackSnapshotEvent,
  BotQueueResponse,
  BotVoiceChannel,
  BotVoiceChannelsResponse,
  LoopMode,
  MixerState,
  MixerTrack,
  PlaybackTarget,
  Song,
} from "@/types/bot-api";
import { getYouTubeVideoId } from "@/lib/playlists/youtube";
import type { PlaylistItem, PlaylistsPage } from "@/types/playlists";
import type { SoundpadState } from "@/types/soundpad";
import { ShortcutsDialog } from "@/components/shortcuts-dialog";
import { SoundpadDialog } from "@/components/soundpad-dialog";
import { fetchJson } from "@/lib/fetch-json";
import { changeVolume, usePlayerShortcuts } from "@/lib/shortcuts";
import { ChevronDownIcon, ChevronUpIcon, Gamepad2Icon, ListIcon, ListMusicIcon, LogOutIcon, MusicIcon, PauseIcon, PlayIcon, PlusIcon, SearchIcon, SlidersHorizontalIcon, Trash2Icon, Volume2Icon, VolumeXIcon, XIcon } from "lucide-react";
import { DropdownMenu, Tabs } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type DashboardControlPanelProps = {
  displayName: string;
  avatarUrl: string | null;
  /** The bot is in guilds where the user has no membership yet. */
  hasOtherGuilds: boolean;
  /** Null when the server could not load them; the browser requests them again. */
  initialGuilds: BotGuild[] | null;
  initialPlaylists: PlaylistsPage | null;
  locale: string;
  showLogs: boolean;
};

type PlaybackState = "idle" | "loading" | "buffering" | "playing" | "paused" | "stopped" | "error";

const loopModes: LoopMode[] = ["off", "song", "queue"];
const playbackTargets: PlaybackTarget[] = ["discord", "browser"];

const EVENTS_RETRY_MS = 3000;
const EVENTS_MAX_RETRY_MS = 60_000;
const LINK_PREFETCH_DELAY_MS = 200;

export function DashboardControlPanel({ displayName, avatarUrl, hasOtherGuilds, initialGuilds, initialPlaylists, locale, showLogs }: DashboardControlPanelProps) {
  const t = useTranslations("dashboard.control");
  const [guilds, setGuilds] = useState<BotGuild[]>(() => initialGuilds?.filter((guild) => guild.available) ?? []);
  const [channels, setChannels] = useState<BotVoiceChannel[]>([]);
  const [selectedGuildId, setSelectedGuildId] = useState(() => (guilds.length === 1 ? guilds[0].id : ""));
  const [soundpadContainer, setSoundpadContainer] = useState<HTMLDivElement | null>(null);
  const [selectedChannelId, setSelectedChannelId] = useState("");
  const [youtubeLink, setYoutubeLink] = useState("");
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [queuedSongs, setQueuedSongs] = useState<Song[]>([]);
  const [loop, setLoop] = useState<LoopMode>("off");
  const [mixer, setMixer] = useState<MixerState | null>(null);
  const [soundpad, setSoundpad] = useState<SoundpadState | null>(null);
  const [botInVoice, setBotInVoice] = useState(false);
  const [playbackTarget, setPlaybackTarget] = useState<PlaybackTarget>("discord");
  const [isQueueExpanded, setIsQueueExpanded] = useState(false);
  const [browserSessionId] = useState(() => crypto.randomUUID());
  const [browserAudioUrl, setBrowserAudioUrl] = useState<string | null>(null);
  const [playbackState, setPlaybackState] = useState<PlaybackState>("idle");
  const [statusMessage, setStatusMessage] = useState(() => t(!initialGuilds ? "status.idle" : guilds.length ? "status.guildsReady" : "status.noGuilds"));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  /** What a shortcut changed, since its control may be out of sight. */
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const showNotice = useCallback((text: string) => setNotice({ text }), []);
  const [isPending, startTransition] = useTransition();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const browserTelemetry = useRef(new Map<string, { proof: string; sent: Set<string> }>());
  const playbackEventEpochRef = useRef(0);
  const queueVersion = useRef(0);
  const eventSourceRef = useRef<EventSource | null>(null);
  const lastSnapshotRef = useRef<BotPlaybackSnapshotEvent | null>(null);
  const commandChainRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    setMixer(null);
    setSoundpad(null);
    setBotInVoice(false);
  }, [selectedGuildId]);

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
    if (initialGuilds) return;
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
  }, [initialGuilds, t]);

  // The page does not wait for Discord. Guilds joined after the last sync appear when this answers.
  useEffect(() => {
    if (!initialGuilds || !hasOtherGuilds) return;
    let ignore = false;

    fetchJson<BotGuildsResponse>("/api/bot/guilds").then(({ data }) => {
      const known = new Set(initialGuilds.map((guild) => guild.id));
      const joined = data.guilds.filter((guild) => guild.available && !known.has(guild.id));
      if (ignore || joined.length === 0) return;

      const hadGuilds = initialGuilds.some((guild) => guild.available);
      setGuilds((current) => [...current, ...joined]);
      if (hadGuilds) return;
      setStatusMessage(t("status.guildsReady"));
      if (joined.length === 1) setSelectedGuildId(joined[0].id);
    }).catch(() => {});

    return () => { ignore = true; };
  }, [hasOtherGuilds, initialGuilds, t]);

  // The bot resolves the video while the user moves to the button, so playing it does not wait for YouTube.
  useEffect(() => {
    const link = youtubeLink.trim();
    if (isBrowserPlayback || !selectedGuildId || !getYouTubeVideoId(link)) return;

    const timer = setTimeout(() => {
      void fetch("/api/bot/commands/prefetch", {
        body: JSON.stringify({ guildId: selectedGuildId, link }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      }).catch(() => {});
    }, LINK_PREFETCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isBrowserPlayback, selectedGuildId, youtubeLink]);

  useEffect(() => {
    const epoch = ++playbackEventEpochRef.current;

    if (isBrowserPlayback || !selectedGuildId) {
      return;
    }

    let latestEpoch = -1;
    let latestRevision = -1;
    let latestPlayback = "";
    let latestSoundpad: string | undefined;
    let retryDelay = EVENTS_RETRY_MS;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    lastSnapshotRef.current = null;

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
      retryDelay = EVENTS_RETRY_MS;
      lastSnapshotRef.current = snapshot;
      // Soundpad effects publish snapshots too; they must not reset playback messages and errors.
      const { revision: _revision, updatedAt: _updatedAt, soundpad: nextSoundpad, ...playback } = snapshot;
      setSoundpad(nextSoundpad ?? null);
      setBotInVoice(snapshot.voiceChannelId !== null);
      const playbackKey = JSON.stringify(playback);
      const soundpadKey = JSON.stringify(nextSoundpad);
      const onlySoundpadChanged = playbackKey === latestPlayback && soundpadKey !== latestSoundpad;
      latestPlayback = playbackKey;
      latestSoundpad = soundpadKey;
      if (onlySoundpadChanged) return;
      syncQueue(snapshot, snapshot.status);
    };

    function connect() {
      const events = new EventSource(`/api/bot/guilds/${encodeURIComponent(selectedGuildId)}/playback/events`);
      eventSourceRef.current = events;
      events.addEventListener("open", () => {
        // A reconnect may target a restarted bot whose in-memory epoch restarted.
        latestEpoch = -1;
        latestRevision = -1;
        latestPlayback = "";
      });
      events.addEventListener("snapshot", handleSnapshot);
      events.addEventListener("error", () => {
        // The browser reconnects dropped streams by itself, but gives up after an HTTP error.
        if (events.readyState !== EventSource.CLOSED || eventSourceRef.current !== events) return;
        retryTimer = setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, EVENTS_MAX_RETRY_MS);
      });
    }

    connect();

    return () => {
      clearTimeout(retryTimer);
      eventSourceRef.current?.close();
      eventSourceRef.current = null;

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

        // The queue arrives as the first event of the playback stream.
        const channelsData = await fetchJson<BotVoiceChannelsResponse>(`/api/bot/guilds/${selectedGuildId}/channels`);

        if (ignore) {
          return;
        }

        const usableChannels = channelsData.data.channels.filter((channel) => channel.canConnect && channel.canSpeak);
        setChannels(usableChannels);

        setSelectedChannelId((current) => {
          if (usableChannels.length === 1) return usableChannels[0].id;
          return usableChannels.some((channel) => channel.id === current) ? current : "";
        });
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
  }, [browserSessionId, isBrowserPlayback, selectedGuildId, t]);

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

  /**
   * Shows the expected result of a Discord command at once and restores the state of the bot if it fails.
   * Commands run in the order they were given, even when the user is faster than the network.
   */
  function runDiscordCommand(command: string, body: Record<string, unknown>, showExpected?: () => void) {
    if (!selectedGuildId) {
      runCommand(async () => { throw new Error(t("errors.missingGuild")); });
      return;
    }

    const epoch = playbackEventEpochRef.current;
    setErrorMessage(null);
    if (showExpected) showExpected();
    else setPlaybackState("loading");

    const request = commandChainRef.current.then(() => fetchJson<BotCommandResponse>(`/api/bot/commands/${command}`, {
      body: JSON.stringify({ guildId: selectedGuildId, ...body }),
      method: "POST",
    }));
    commandChainRef.current = request.catch(() => {});
    void request.then(() => refreshQueue(epoch)).catch((error) => {
      if (epoch !== playbackEventEpochRef.current) return;
      if (lastSnapshotRef.current) syncQueue(lastSnapshotRef.current, lastSnapshotRef.current.status);
      else setPlaybackState("error");
      setErrorMessage(getErrorMessage(error));
      setStatusMessage(t("status.commandFailed"));
    });
  }

  /** Only needed when the playback stream, which reports every change, is not connected. */
  async function refreshQueue(epoch: number) {
    if (epoch !== playbackEventEpochRef.current) return;
    const snapshot = lastSnapshotRef.current;

    if (snapshot && eventSourceRef.current?.readyState === EventSource.OPEN) {
      setPlaybackState((current) => (current === "loading" ? snapshot.mixer?.status ?? snapshot.status : current));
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
        setPlaybackState("playing");
      } else {
        await fetchJson<BotCommandResponse>("/api/bot/commands/play", {
          body: JSON.stringify({ guildId: selectedGuildId, link: youtubeLink.trim(), voiceChannelId: selectedChannelId }),
          method: "POST",
        });
        await refreshQueue(epoch);
      }

      setYoutubeLink("");
      setStatusMessage(isBrowserPlayback ? t("status.browserPlaying") : t("status.playing"));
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
        setPlaybackState("playing");
      } else {
        await fetchJson<BotCommandResponse>("/api/bot/commands/play", {
          body: JSON.stringify({
            guildId: selectedGuildId,
            link: item.youtubeUrl,
            // Saved with the item, so the bot does not need to ask YouTube again.
            metadata: item.duration ? { duration: item.duration, title: item.name.slice(0, 300) } : undefined,
            voiceChannelId: selectedChannelId,
          }),
          method: "POST",
        });
        await refreshQueue(epoch);
      }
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
    setStatusMessage(message);

    if (!isBrowserPlayback) {
      const isToggle = command === "pause" || command === "resume";
      runDiscordCommand(command, {}, isToggle ? () => setPlaybackState(nextState) : undefined);
      return;
    }

    runCommand(() => handleBrowserSimpleCommand(command, nextState));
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
    setStatusMessage(t("status.loopChanged", { mode: getLoopLabel(mode, t) }));

    if (!isBrowserPlayback) {
      runDiscordCommand("loop", { mode }, () => setLoop(mode));
      return;
    }

    runCommand(async () => {
      setLoop(mode);
      const data = await fetchJson<BotBrowserQueueResponse>(`/api/bot/browser/${browserSessionId}/loop`, {
        body: JSON.stringify({ mode }),
        method: "POST",
      });
      syncBrowserQueue(data.data);
      setPlaybackState(playbackState === "paused" ? "paused" : currentSong ? "playing" : "idle");
    });
  }

  function handleQueueRemove(index: number) {
    setStatusMessage(t("status.queueItemRemoved"));

    if (!isBrowserPlayback) {
      runDiscordCommand("queue-remove", { index }, () => setQueuedSongs((songs) => songs.filter((_, position) => position !== index)));
      return;
    }

    runCommand(async () => {
      const data = await fetchJson<BotBrowserQueueActionResponse>(`/api/bot/browser/${browserSessionId}/queue-remove`, {
        body: JSON.stringify({ index }),
        method: "POST",
      });
      syncBrowserQueue(data.data);
      setPlaybackState(data.data.currentSong ? "playing" : "idle");
    });
  }

  function handleQueueMove(fromIndex: number, toIndex: number) {
    setStatusMessage(t("status.queueItemMoved"));

    if (!isBrowserPlayback) {
      runDiscordCommand("queue-move", { fromIndex, toIndex }, () => setQueuedSongs((songs) => {
        const next = [...songs];
        next.splice(toIndex, 0, ...next.splice(fromIndex, 1));
        return next;
      }));
      return;
    }

    runCommand(async () => {
      const data = await fetchJson<BotBrowserQueueActionResponse>(`/api/bot/browser/${browserSessionId}/queue-move`, {
        body: JSON.stringify({ fromIndex, toIndex }),
        method: "POST",
      });
      syncBrowserQueue(data.data);
      setPlaybackState(data.data.currentSong ? "playing" : "idle");
    });
  }

  function handleQueuePlayNow(index: number) {
    setStatusMessage(t("status.queueItemPlayingNow"));

    if (!isBrowserPlayback) {
      runDiscordCommand("queue-play-now", { index });
      return;
    }

    runCommand(async () => {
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
    });
  }

  const pause = () => handleSimpleCommand("pause", "paused", t("status.pausing"));
  const resume = () => handleSimpleCommand("resume", "playing", t("status.resuming"));
  const skip = () => handleSimpleCommand("skip", "playing", t("status.skipping"));

  // On Discord, the volume belongs to the channels of the mixer, which handle it themselves.
  usePlayerShortcuts((shortcut) => {
    const audio = audioRef.current;
    if (!canUseQueueCommands || !currentSong) return false;

    if (shortcut.type === "toggle") {
      if (playbackState === "paused") resume();
      else pause();
    } else if (shortcut.type === "skip") {
      skip();
    } else if (shortcut.type === "volume" && isBrowserPlayback && audio) {
      const volume = changeVolume(Math.round(audio.volume * 100), shortcut.step);
      audio.volume = volume / 100;
      showNotice(t("shortcuts.notice.volume", { value: volume }));
    } else if (shortcut.type === "mute" && isBrowserPlayback && audio) {
      audio.muted = !audio.muted;
      showNotice(t(audio.muted ? "shortcuts.notice.muted" : "shortcuts.notice.unmuted"));
    } else {
      return false;
    }
    return true;
  });

  const showSoundpad = !isBrowserPlayback && Boolean(selectedGuildId);

  return (
    <section className="grid h-full min-h-0 grid-rows-[48px_minmax(0,1fr)_auto]" aria-label={t("aria")}>
      <DashboardHeader avatarUrl={avatarUrl} displayName={displayName} locale={locale} showLogs={showLogs} guilds={guilds} channels={channels} selectedGuildId={selectedGuildId} selectedChannelId={selectedChannelId} onGuildChange={setSelectedGuildId} onChannelChange={setSelectedChannelId} playbackTarget={playbackTarget} onPlaybackTargetChange={setPlaybackTarget} loop={loop} onLoopChange={handleLoopChange} canUseQueueCommands={canUseQueueCommands} t={t} />
      <StatusToast statusMessage={statusMessage} errorMessage={errorMessage} />
      <ShortcutNotice notice={notice} />
      <div ref={setSoundpadContainer} className="relative grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-2 p-2 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] lg:grid-rows-1 lg:gap-3 lg:px-4 lg:py-3">
        <div className="relative flex min-h-0 min-w-0 flex-col">
          {/* The bottom space keeps the end of the list clear of the soundpad button. */}
          <div className={`flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain ${showSoundpad ? "pb-14" : ""}`}>
            <PlaylistExplorer
              canControl={canControl}
              initialPlaylists={initialPlaylists}
              onAddToQueue={(item) => handlePlaylistItemCommand(item, "queue")}
              onPlay={(item) => handlePlaylistItemCommand(item, "play")}
              canPlayAlong={!isBrowserPlayback}
              onPlayAlong={(item) => handlePlayAlong({ query: item.youtubeUrl })}
            />
          </div>
          {showSoundpad && <SoundpadDialog key={selectedGuildId} botInVoice={botInVoice} channel={channels.find((channel) => channel.id === selectedChannelId)} container={soundpadContainer} guildId={selectedGuildId} soundpad={soundpad} />}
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
                <SlidersHorizontalIcon aria-hidden="true" className="mr-2 inline size-4" />{t("mixer.tab")}
              </Tabs.Trigger>
              <Tabs.Trigger className="min-h-10 border-b-2 border-transparent px-1 hover:bg-muted data-[state=active]:border-secondary data-[state=active]:text-secondary" value="queue">
                <ListMusicIcon aria-hidden="true" className="mr-2 inline size-4" />{t("mixer.queue")} ({queuedSongs.length})
              </Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content forceMount value="mixer" className="min-h-0 flex-1 data-[state=inactive]:hidden">
              {!isBrowserPlayback && selectedGuildId ? (
                <MixerPanel key={selectedGuildId} guildId={selectedGuildId} mixer={mixer} onNotice={showNotice} />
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
          onPause={pause}
          onPlay={resume}
          onSkip={skip}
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

function StatusToast({ statusMessage, errorMessage }: { statusMessage: string; errorMessage: string | null }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), 4000);
    return () => clearTimeout(timer);
  }, [statusMessage, errorMessage]);
  return visible ? <div role={errorMessage ? "alert" : "status"} className={`fixed right-4 top-14 z-[60] max-w-[min(24rem,calc(100vw-2rem))] border bg-card px-4 py-3 font-mono text-xs shadow-lg ${errorMessage ? "border-red-400 text-red-300" : "border-secondary/50 text-foreground"}`}>{errorMessage ?? statusMessage}</div> : null;
}

function ShortcutNotice({ notice }: { notice: { text: string } | null }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!notice) return;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), 1500);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-28 z-[60] flex justify-center md:bottom-20">
      {visible && notice && <p className="max-w-md truncate border border-secondary/50 bg-card px-4 py-2 font-mono text-xs shadow-lg">{notice.text}</p>}
    </div>
  );
}

function DashboardHeader({ displayName, avatarUrl, locale, showLogs, guilds, channels, selectedGuildId, selectedChannelId, onGuildChange, onChannelChange, playbackTarget, onPlaybackTargetChange, loop, onLoopChange, canUseQueueCommands, t }: {
  displayName: string; avatarUrl: string | null; locale: string; showLogs: boolean; guilds: BotGuild[]; channels: BotVoiceChannel[]; selectedGuildId: string; selectedChannelId: string;
  onGuildChange: (id: string) => void; onChannelChange: (id: string) => void; playbackTarget: PlaybackTarget; onPlaybackTargetChange: (target: PlaybackTarget) => void;
  loop: LoopMode; onLoopChange: (mode: LoopMode) => void; canUseQueueCommands: boolean; t: DashboardTranslations;
}) {
  const dashboard = useTranslations("dashboard");
  const logs = useTranslations("logs");
  return (
    <header className="relative z-50 flex h-12 min-w-0 items-center gap-2 border-b bg-card/95 px-4 font-mono backdrop-blur sm:gap-4">
      <Link href="/" className="flex shrink-0 items-center gap-2 focus-visible:outline-2 focus-visible:outline-ring">
        <span className="relative size-7 overflow-hidden bg-black"><Image alt="RatoMusicBot" className="object-cover object-[50%_58%]" fill priority sizes="28px" src={ratLogo} /></span>
        <span className="terminal-glow-text font-display hidden text-lg font-semibold text-primary lg:block">RatoMusicBot</span>
      </Link>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1 sm:gap-2">
        <Select onValueChange={onGuildChange} value={selectedGuildId}>
          <SelectTrigger aria-label={t("guildLabel")} title={t("guildLabel")} className="h-9 min-w-0 max-w-[340px] flex-[1.5] border-0 bg-transparent px-3 text-xs shadow-none md:h-9"><Gamepad2Icon className="size-4 shrink-0 text-secondary" aria-hidden="true" /><SelectValue placeholder={t("guildPlaceholder")} /></SelectTrigger>
          <SelectContent position="popper" align="start" sideOffset={4}>{guilds.map((guild) => <SelectItem key={guild.id} value={guild.id}>{guild.name}</SelectItem>)}</SelectContent>
        </Select>
        <Select disabled={!selectedGuildId || channels.length === 0} onValueChange={onChannelChange} value={selectedChannelId}>
          <SelectTrigger aria-label={t("channelLabel")} title={t("channelLabel")} className="h-9 min-w-0 max-w-[240px] flex-1 border-0 bg-transparent px-3 text-xs shadow-none md:h-9"><Volume2Icon className="size-4 shrink-0 text-secondary" aria-hidden="true" /><SelectValue placeholder={t("channelPlaceholder")} /></SelectTrigger>
          <SelectContent position="popper" align="start" sideOffset={4}>{channels.map((channel) => <SelectItem key={channel.id} value={channel.id}>{channel.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <BotStatusCard variant="compact" />
        <ShortcutsDialog />
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="flex h-9 min-w-0 items-center gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={displayName}>
            <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full border border-primary/50 bg-primary/10 text-xs font-bold text-primary">{avatarUrl ? <img src={avatarUrl} alt="" className="size-full object-cover" /> : displayName.slice(0, 1).toLocaleUpperCase()}</span>
            <span className="hidden max-w-28 truncate text-xs sm:block">{displayName}</span><ChevronDownIcon aria-hidden="true" className="size-4 text-muted-foreground" />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={5} className="z-[70] min-w-52 border border-border bg-popover p-1 font-mono text-xs shadow-xl">
            <DropdownMenu.Label className="px-2 py-2 text-muted-foreground">{t("playbackTargetTitle")}</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={playbackTarget} onValueChange={(value) => onPlaybackTargetChange(value as PlaybackTarget)}>{playbackTargets.map((target) => <DropdownMenu.RadioItem key={target} value={target} className="cursor-pointer px-2 py-2 outline-none data-[highlighted]:bg-muted data-[state=checked]:text-secondary"><DropdownMenu.ItemIndicator>✓ </DropdownMenu.ItemIndicator>{t(`playbackTarget.${target}`)}</DropdownMenu.RadioItem>)}</DropdownMenu.RadioGroup>
            <DropdownMenu.Separator className="my-1 h-px bg-border" />
            <DropdownMenu.Label className="px-2 py-2 text-muted-foreground">{t("loopTitle")}</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={loop} onValueChange={(value) => onLoopChange(value as LoopMode)}>{loopModes.map((mode) => <DropdownMenu.RadioItem key={mode} value={mode} disabled={!canUseQueueCommands} className="cursor-pointer px-2 py-2 outline-none data-[highlighted]:bg-muted data-[state=checked]:text-secondary data-[disabled]:opacity-40"><DropdownMenu.ItemIndicator>✓ </DropdownMenu.ItemIndicator>{getLoopLabel(mode, t)}</DropdownMenu.RadioItem>)}</DropdownMenu.RadioGroup>
            <DropdownMenu.Separator className="my-1 h-px bg-border" />
            {showLogs && <DropdownMenu.Item asChild><Link href="/dashboard/logs" className="flex items-center gap-2 px-2 py-2 outline-none data-[highlighted]:bg-muted"><ListIcon className="size-4" />{logs("title")}</Link></DropdownMenu.Item>}
            <form action={`/auth/logout?locale=${encodeURIComponent(locale)}`} method="post"><DropdownMenu.Item asChild><button type="submit" className="flex w-full items-center gap-2 px-2 py-2 text-red-300 outline-none data-[highlighted]:bg-muted"><LogOutIcon className="size-4" />{dashboard("logoutAria")}</button></DropdownMenu.Item></form>
          </DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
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
        <PlayerIconButton disabled={!canResume} label={t("buttons.play")} shortcut="K" icon="play" onClick={onPlay} />
        <PlayerIconButton disabled={!canControlTrack || playbackState === "paused"} label={t("buttons.pause")} shortcut="K" icon="pause" onClick={onPause} secondary />
        <PlayerIconButton disabled={!canControlTrack} label={t("buttons.stop")} icon="stop" onClick={onStop} />
        <PlayerIconButton disabled={!canControlTrack} label={t("buttons.skip")} shortcut="N" icon="skip" onClick={onSkip} secondary />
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

function PlayerIconButton({ disabled, icon, label, onClick, secondary = false, shortcut }: { disabled: boolean; icon: "pause" | "play" | "skip" | "stop"; label: string; onClick: () => void; secondary?: boolean; shortcut?: string }) {
  return (
    <Button
      aria-keyshortcuts={shortcut}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      size="icon"
      title={shortcut ? `${label} (${shortcut})` : label}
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
      (snapshot.soundpad !== undefined && !isSoundpad(snapshot.soundpad)) ||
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

function isSoundpad(value: unknown): value is SoundpadState {
  if (!value || typeof value !== "object") return false;
  const soundpad = value as Partial<SoundpadState>;
  return typeof soundpad.volume === "number" && Array.isArray(soundpad.activeEffects) && soundpad.activeEffects.every((effect) => typeof effect?.id === "string" && typeof effect.soundId === "string");
}

function isMixer(value: unknown): value is MixerState {
  if (!value || typeof value !== "object") return false;
  const mixer = value as Partial<MixerState>;
  return typeof mixer.id === "string" && ["buffering", "playing", "paused"].includes(mixer.status ?? "") && Array.isArray(mixer.tracks) && mixer.tracks.every((track) => {
    const item = track as Partial<MixerTrack>;
    return typeof item.id === "string" && isSong(item.song) && typeof item.muted === "boolean" && typeof item.volume === "number" && item.volume >= 0 && item.volume <= 100 && ["buffering", "playing", "paused", "ended", "error"].includes(item.status ?? "");
  });
}

function MixerPanel({ guildId, mixer, onNotice }: { guildId: string; mixer: MixerState | null; onNotice: (text: string) => void }) {
  const t = useTranslations("dashboard.control.mixer");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tracks = mixer?.tracks ?? [];
  const sessionId = mixer?.id ?? "";
  const slots = useRef(new Map<string, number>());
  for (const id of slots.current.keys()) {
    if (!tracks.some((track) => track.id === id)) slots.current.delete(id);
  }
  for (const track of tracks) {
    if (!slots.current.has(track.id)) {
      slots.current.set(track.id, [0, 1, 2, 3].find((slot) => !Array.from(slots.current.values()).includes(slot)) ?? 0);
    }
  }

  // The shortcuts change one channel: the only song that is playing, or the one chosen by its number.
  const [chosenId, setChosenId] = useState("");
  const selected = tracks.find((track) => track.id === chosenId) ?? tracks[0];
  usePlayerShortcuts((shortcut) => {
    if (shortcut.type !== "channel" || tracks.length < 2) return false;
    const track = tracks.find(({ id }) => slots.current.get(id) === shortcut.index);
    if (!track) return false;
    setChosenId(track.id);
    onNotice(t("channelChosen", { number: String(shortcut.index + 1).padStart(2, "0"), title: track.song.title }));
    return true;
  });

  async function command(name: string, data: Record<string, unknown>) {
    // Volume changes are sent while the slider moves, so they must not disable the controls.
    const locksControls = name !== "volume";
    if (locksControls) setBusy(true);
    setError("");
    try {
      await fetchJson<{ ok: true; message: string }>(`/api/bot/commands/mixer-${name}`, {
        method: "POST", body: JSON.stringify({ guildId, ...data }),
      });
      return true;
    } catch (reason) {
      setError(getErrorMessage(reason));
      return false;
    } finally {
      if (locksControls) setBusy(false);
    }
  }

  function submit() {
    const cleanQuery = query.trim();
    if (!cleanQuery || busy || tracks.length >= 4 || !mixer) return;
    void command("add", { sessionId, query: cleanQuery, volume: 100 })
      .then((ok) => { if (ok) setQuery(""); });
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col font-mono">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-4">
        <h2 className="text-sm font-bold">{t("title")}</h2>
        <span className="shrink-0 text-[10px] text-muted-foreground">{t("occupancy", { count: tracks.length })}</span>
      </div>
      <div className="shrink-0 px-2 pb-2">
        <div className="flex min-w-0 items-center border border-border bg-background focus-within:ring-1 focus-within:ring-ring">
          <SearchIcon aria-hidden="true" className="ml-3 size-4 shrink-0 text-muted-foreground" />
          <Input className="min-w-0 flex-1 border-0 bg-transparent px-2 text-xs shadow-none focus-visible:ring-0 disabled:bg-transparent dark:bg-transparent dark:disabled:bg-transparent" aria-label={t("query", { number: tracks.length + 1 })} placeholder={t("queryPlaceholder")} value={query} disabled={!mixer || tracks.length >= 4} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") submit(); }} />
          <Button size="icon" variant="ghost" className="shrink-0 border-l border-border text-secondary hover:bg-secondary/10 hover:text-secondary disabled:text-muted-foreground" aria-label={t("add")} title={t("add")} disabled={busy || tracks.length >= 4 || !query.trim() || !mixer} onClick={submit}><PlusIcon aria-hidden="true" /></Button>
        </div>
        {error && <p role="alert" className="px-1 pt-2 text-xs text-red-300">{error}</p>}
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-2 pb-3">
        {!mixer && <p className="px-1 pb-2 text-xs text-muted-foreground">{t("copy")}</p>}
        {tracks.map((track) => (
          <MixerTrackRow key={`${sessionId}:${track.id}`} track={track} slot={slots.current.get(track.id) ?? 0} sessionId={sessionId} onCommand={command} onNotice={onNotice} selected={track === selected} showSelected={tracks.length > 1} busy={busy} t={t} />
        ))}
      </div>

    </div>
  );
}

const VOLUME_INTERVAL_MS = 80;
const mixerColors = ["#00E5E5", "#D78BF5", "#50E39A", "#FFAE57"];

function MixerTrackRow({ track, slot, sessionId, onCommand, onNotice, selected, showSelected, busy, t }: { track: MixerTrack; slot: number; sessionId: string; onCommand: (name: string, data: Record<string, unknown>) => Promise<boolean>; onNotice: (text: string) => void; selected: boolean; showSelected: boolean; busy: boolean; t: ReturnType<typeof useTranslations> }) {
  const [value, setValue] = useState(track.volume);
  const pending = useRef(false);
  const latest = useRef<number | null>(null);
  // The first value goes out immediately; later ones replace each other until the next interval.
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
      await new Promise((resolve) => setTimeout(resolve, VOLUME_INTERVAL_MS));
    }
    pending.current = false;
  };
  // While values are being sent, the events of the bot only repeat older ones.
  useEffect(() => { if (!pending.current) setValue(track.volume); }, [track.volume]);
  const muteLabel = track.muted ? t("unmute") : t("mute");
  const pauseLabel = track.status === "paused" ? t("resume") : t("pause");
  const pauseDisabled = busy || track.status === "error" || track.status === "ended";
  const setVolume = (volume: number) => { setValue(volume); void send(volume); };
  const toggleMute = () => void onCommand("mute", { sessionId, trackId: track.id, muted: !track.muted });
  const togglePause = () => void onCommand(track.status === "paused" ? "resume" : "pause", { sessionId, trackId: track.id });

  usePlayerShortcuts((shortcut) => {
    const title = track.song.title;
    if (shortcut.type === "volume") {
      if (busy) return true;
      const volume = changeVolume(value, shortcut.step);
      setVolume(volume);
      onNotice(t("volumeChanged", { title, value: volume }));
    } else if (shortcut.type === "mute") {
      if (busy) return true;
      toggleMute();
      onNotice(`${muteLabel}: ${title}`);
    } else if (shortcut.type === "toggleChannel") {
      if (pauseDisabled) return true;
      togglePause();
      onNotice(`${pauseLabel}: ${title}`);
    } else {
      return false;
    }
    return true;
  }, selected);

  const color = mixerColors[slot];
  const statusColor = { playing: "#50E39A", paused: "#FFCE5C", buffering: "#63B3FF", error: "#FF6B6B", ended: "#a1a1aa" }[track.status];

  return (
    <div role="group" aria-label={track.song.title} aria-current={selected && showSelected ? "true" : undefined} className="mixer-card min-w-0 border bg-[#111115] p-3 aria-current:bg-[#1d1d24]" style={selected && showSelected ? { borderColor: color } : { borderLeftColor: color }}>
      <div className="flex min-w-0 items-start gap-2">
        <div className="grid size-11 shrink-0 place-items-center overflow-hidden bg-muted">
          {track.song.thumbnailUrl ? <img className="h-full w-full object-cover" src={track.song.thumbnailUrl} alt="" loading="lazy" /> : <MusicIcon className="size-5 text-muted-foreground" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-[10px]"><span className="font-bold" style={{ color }}>CH {String(slot + 1).padStart(2, "0")}</span><span className="flex items-center gap-1 text-muted-foreground"><span className="size-1.5 rounded-full" style={{ backgroundColor: statusColor }} />{t(`status.${track.status}`)}</span></div>
          <p className="mt-1 truncate text-xs font-semibold" title={track.song.title}>{track.song.title}</p>
        </div>
        <button type="button" className="mixer-icon shrink-0 text-muted-foreground hover:text-white" aria-label={t("remove")} title={t("remove")} disabled={busy} onClick={() => void onCommand("remove", { sessionId, trackId: track.id })}><XIcon aria-hidden="true" className="size-4" /></button>
      </div>
      {track.status === "error" && <p className="mt-2 text-[10px] text-red-300">{t("trackError")} <button type="button" disabled title={t("retryUnavailable")} className="underline decoration-dotted text-muted-foreground">{t("retry")}</button> <span className="text-muted-foreground">{t("retryUnavailable")}</span></p>}
      <div className="mt-3 flex min-w-0 items-center gap-2">
        <button type="button" className="mixer-icon" style={{ color }} aria-label={pauseLabel} title={pauseLabel} disabled={pauseDisabled} onClick={togglePause}>{track.status === "paused" ? <PlayIcon aria-hidden="true" className="size-4" /> : <PauseIcon aria-hidden="true" className="size-4" />}</button>
        <button type="button" className={`mixer-icon ${track.muted ? "text-red-300" : "text-muted-foreground"}`} aria-label={muteLabel} aria-pressed={track.muted} title={muteLabel} disabled={busy} onClick={toggleMute}>{track.muted ? <VolumeXIcon aria-hidden="true" className="size-4" /> : <Volume2Icon aria-hidden="true" className="size-4" />}</button>
        <input className="mixer-range min-w-0 flex-1" style={{ accentColor: color, background: `linear-gradient(to right, ${color} ${value}%, #35313a ${value}%)` }} aria-label={t("trackVolume", { title: track.song.title })} type="range" min="0" max="100" value={value} disabled={busy} onChange={(event) => setVolume(Number(event.target.value))} />
        <span className="w-9 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground">{value}%</span>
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
