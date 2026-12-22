"use client";

import { useDeferredValue, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import type { PlaylistApiErrorResponse, PlaylistItem, PlaylistPagination, PlaylistSummary } from "@/types/playlists";
import { PlaylistCreateForm, type CreatePlaylistValues } from "./playlist-create-form";
import { PlaylistDetail } from "./playlist-detail";
import { PlaylistEmptyState } from "./playlist-empty-state";
import { PlaylistErrorState } from "./playlist-error-state";
import { PlaylistFolderCard } from "./playlist-folder-card";
import { PlaylistSkeleton } from "./playlist-skeleton";
import { PlaylistToolbar } from "./playlist-toolbar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type PlaylistExplorerProps = {
  canControl: boolean;
  canPlayAlong: boolean;
  onAddToQueue: (item: PlaylistItem) => void;
  onPlay: (item: PlaylistItem) => void;
  onPlayAlong: (item: PlaylistItem) => void;
};

type PlaylistsResponse = {
  ok: true;
  data: {
    pagination: PlaylistPagination;
    playlists: PlaylistSummary[];
  };
};

type PlaylistItemsResponse = {
  ok: true;
  data: {
    items: PlaylistItem[];
    pagination: PlaylistPagination;
  };
};

type CreatePlaylistResponse = {
  ok: true;
  data: {
    playlist: PlaylistSummary;
  };
};

type CreatePlaylistItemResponse = {
  ok: true;
  data: {
    item: PlaylistItem;
  };
};

type DeletePlaylistResponse = {
  ok: true;
  data: {
    playlistId: string;
  };
};

type DeletePlaylistItemResponse = {
  ok: true;
  data: {
    item: PlaylistItem;
  };
};

type PlaylistFilter = "all" | "owned" | "recent";

const playlistLimit = 12;
const itemLimit = 25;

export function PlaylistExplorer({ canControl, canPlayAlong, onAddToQueue, onPlay, onPlayAlong }: PlaylistExplorerProps) {
  const t = useTranslations("dashboard.control");
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedPlaylistId = searchParams.get("playlist");
  const ignoredRequestedPlaylistIdRef = useRef<string | null>(null);
  const [playlistSearch, setPlaylistSearch] = useState(() => searchParams.get("q") ?? "");
  const [playlistFilter, setPlaylistFilter] = useState<PlaylistFilter>(() => getPlaylistFilter(searchParams.get("filter")));
  const [itemSearch, setItemSearch] = useState(() => searchParams.get("itemQ") ?? "");
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [items, setItems] = useState<PlaylistItem[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistSummary | null>(null);
  const [playlistPagination, setPlaylistPagination] = useState<PlaylistPagination | null>(null);
  const [itemPagination, setItemPagination] = useState<PlaylistPagination | null>(null);
  const [isLoadingPlaylists, setIsLoadingPlaylists] = useState(true);
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [itemError, setItemError] = useState<string | null>(null);
  const [createPlaylistError, setCreatePlaylistError] = useState<string | null>(null);
  const [createItemError, setCreateItemError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false);
  const [isCreatingPlaylist, setIsCreatingPlaylist] = useState(false);
  const [isCreatingItem, setIsCreatingItem] = useState(false);
  const [deleteItemId, setDeleteItemId] = useState<string | null>(null);
  const [isDeletingPlaylist, setIsDeletingPlaylist] = useState(false);
  const [showDeletePlaylist, setShowDeletePlaylist] = useState(false);
  const [playlistRefreshKey, setPlaylistRefreshKey] = useState(0);
  const [itemRefreshKey, setItemRefreshKey] = useState(0);
  const deferredPlaylistSearch = useDeferredValue(playlistSearch.trim());
  const deferredItemSearch = useDeferredValue(itemSearch.trim());

  useEffect(() => {
    let ignore = false;

    async function loadPlaylists() {
      setIsLoadingPlaylists(true);
      setPlaylistError(null);

      try {
        const data = await fetchPlaylistJson<PlaylistsResponse>(buildPlaylistsUrl(deferredPlaylistSearch, 0));

        if (ignore) {
          return;
        }

        setPlaylists(data.data.playlists);
        setPlaylistPagination(data.data.pagination);
      } catch (error) {
        if (!ignore) {
          setPlaylistError(getErrorMessage(error));
          setPlaylists([]);
          setPlaylistPagination(null);
        }
      } finally {
        if (!ignore) {
          setIsLoadingPlaylists(false);
        }
      }
    }

    void loadPlaylists();

    return () => {
      ignore = true;
    };
  }, [deferredPlaylistSearch, playlistRefreshKey]);

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());

    setQueryParam(params, "q", playlistSearch.trim());
    setQueryParam(params, "filter", playlistFilter === "all" ? "" : playlistFilter);
    setQueryParam(params, "playlist", selectedPlaylist?.id ?? "");
    setQueryParam(params, "itemQ", itemSearch.trim());

    const query = params.toString();

    if (query !== searchParams.toString()) {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
  }, [itemSearch, pathname, playlistFilter, playlistSearch, router, searchParams, selectedPlaylist?.id]);

  useEffect(() => {
    if (!requestedPlaylistId) {
      ignoredRequestedPlaylistIdRef.current = null;
      return;
    }

    if (ignoredRequestedPlaylistIdRef.current === requestedPlaylistId || selectedPlaylist?.id === requestedPlaylistId) {
      return;
    }

    const playlist = playlists.find((item) => item.id === requestedPlaylistId);

    if (playlist) {
      handleOpenPlaylist(playlist);
    }
  }, [playlists, requestedPlaylistId, selectedPlaylist?.id]);

  useEffect(() => {
    if (!selectedPlaylist) {
      return;
    }

    let ignore = false;
    const playlistId = selectedPlaylist.id;

    async function loadItems() {
      setIsLoadingItems(true);
      setItemError(null);

      try {
        const data = await fetchPlaylistJson<PlaylistItemsResponse>(buildItemsUrl(playlistId, deferredItemSearch, 0));

        if (ignore) {
          return;
        }

        setItems(data.data.items);
        setItemPagination(data.data.pagination);
      } catch (error) {
        if (!ignore) {
          setItemError(getErrorMessage(error));
          setItems([]);
          setItemPagination(null);
        }
      } finally {
        if (!ignore) {
          setIsLoadingItems(false);
        }
      }
    }

    void loadItems();

    return () => {
      ignore = true;
    };
  }, [deferredItemSearch, itemRefreshKey, selectedPlaylist]);

  async function loadMorePlaylists() {
    if (!playlistPagination?.hasMore || isLoadingPlaylists) {
      return;
    }

    setPlaylistError(null);
    const nextOffset = playlistPagination.offset + playlistPagination.limit;

    try {
      const data = await fetchPlaylistJson<PlaylistsResponse>(buildPlaylistsUrl(deferredPlaylistSearch, nextOffset));
      setPlaylists((current) => [...current, ...data.data.playlists]);
      setPlaylistPagination(data.data.pagination);
    } catch (error) {
      setPlaylistError(getErrorMessage(error));
    }
  }

  async function loadMoreItems() {
    if (!selectedPlaylist || !itemPagination?.hasMore || isLoadingItems) {
      return;
    }

    setItemError(null);
    const nextOffset = itemPagination.offset + itemPagination.limit;

    try {
      const data = await fetchPlaylistJson<PlaylistItemsResponse>(buildItemsUrl(selectedPlaylist.id, deferredItemSearch, nextOffset));
      setItems((current) => [...current, ...data.data.items]);
      setItemPagination(data.data.pagination);
    } catch (error) {
      setItemError(getErrorMessage(error));
    }
  }

  function handleOpenPlaylist(playlist: PlaylistSummary) {
    ignoredRequestedPlaylistIdRef.current = null;
    setSelectedPlaylist(playlist);
    setItemSearch("");
    setItems([]);
    setItemPagination(null);
  }

  function handleBackToPlaylists() {
    ignoredRequestedPlaylistIdRef.current = requestedPlaylistId;
    setSelectedPlaylist(null);
    setItemSearch("");
    setItemError(null);
    setCreateItemError(null);
    setShowDeletePlaylist(false);
  }

  async function handleCreatePlaylist(values: CreatePlaylistValues) {
    setIsCreatingPlaylist(true);
    setCreatePlaylistError(null);

    try {
      const data = await fetchPlaylistJson<CreatePlaylistResponse>("/api/playlists", {
        body: JSON.stringify({
          description: values.description || null,
          name: values.name,
          visibility: values.visibility,
        }),
        method: "POST",
      });

      setPlaylists((current) => [data.data.playlist, ...current]);
      setSelectedPlaylist(data.data.playlist);
      setPlaylistSearch("");
      setShowCreatePlaylist(false);
      setNotice(t("playlistCreateSuccess", { name: data.data.playlist.name }));
    } catch (error) {
      setCreatePlaylistError(getErrorMessage(error));
    } finally {
      setIsCreatingPlaylist(false);
    }
  }

  async function handleCreateItem() {
    if (!selectedPlaylist) {
      return;
    }

    const youtubeUrl = itemSearch.trim();

    if (!youtubeUrl) {
      return;
    }

    setIsCreatingItem(true);
    setCreateItemError(null);

    try {
      const data = await fetchPlaylistJson<CreatePlaylistItemResponse>(`/api/playlists/${selectedPlaylist.id}/items`, {
        body: JSON.stringify({
          youtubeUrl,
        }),
        method: "POST",
      });

      setItems((current) => [...current, data.data.item]);
      setSelectedPlaylist((current) => (current ? { ...current, itemsCount: current.itemsCount + 1, updatedAt: new Date().toISOString() } : current));
      setPlaylists((current) => current.map((playlist) => (playlist.id === selectedPlaylist.id ? { ...playlist, itemsCount: playlist.itemsCount + 1, updatedAt: new Date().toISOString() } : playlist)));
      setItemSearch("");
      setNotice(t("playlistItemCreateSuccess", { title: data.data.item.name }));
    } catch (error) {
      setCreateItemError(getErrorMessage(error));
    } finally {
      setIsCreatingItem(false);
    }
  }

  async function handleDeleteItem(item: PlaylistItem) {
    if (!selectedPlaylist || deleteItemId) {
      return;
    }

    setDeleteItemId(item.id);
    setItemError(null);

    try {
      const data = await fetchPlaylistJson<DeletePlaylistItemResponse>(`/api/playlists/${selectedPlaylist.id}/items/${item.id}`, {
        method: "DELETE",
      });

      setItems((current) => current.filter((playlistItem) => playlistItem.id !== data.data.item.id));
      setSelectedPlaylist((current) => (current ? { ...current, itemsCount: Math.max(current.itemsCount - 1, 0), updatedAt: new Date().toISOString() } : current));
      setPlaylists((current) => current.map((playlist) => (playlist.id === selectedPlaylist.id ? { ...playlist, itemsCount: Math.max(playlist.itemsCount - 1, 0), updatedAt: new Date().toISOString() } : playlist)));
      setNotice(t("playlistItemDeleteSuccess", { title: data.data.item.name }));
    } catch (error) {
      setItemError(getErrorMessage(error));
    } finally {
      setDeleteItemId(null);
    }
  }

  async function handleDeletePlaylist() {
    if (!selectedPlaylist || isDeletingPlaylist) {
      return;
    }

    const playlistToDelete = selectedPlaylist;
    setIsDeletingPlaylist(true);
    setItemError(null);

    try {
      await fetchPlaylistJson<DeletePlaylistResponse>(`/api/playlists/${playlistToDelete.id}`, {
        method: "DELETE",
      });

      setPlaylists((current) => current.filter((playlist) => playlist.id !== playlistToDelete.id));
      setSelectedPlaylist(null);
      setItems([]);
      setItemPagination(null);
      setShowDeletePlaylist(false);
      setNotice(t("playlistDeleteSuccess", { name: playlistToDelete.name }));
    } catch (error) {
      setItemError(getErrorMessage(error));
    } finally {
      setIsDeletingPlaylist(false);
    }
  }

  const hasPlaylistSearch = playlistSearch.trim().length > 0;
  const visiblePlaylists = filterPlaylists(playlists, playlistFilter);
  const playlistFilters: Array<{ label: string; value: PlaylistFilter }> = [
    { label: t("playlistTabAll"), value: "all" },
    { label: t("playlistTabOwned"), value: "owned" },
    { label: t("playlistTabRecent"), value: "recent" },
  ];

  return (
    <Card className="neon-purple-border min-w-0 shrink-0 grow p-0" aria-label={t("playlistsAria")}>
      <div className="flex min-w-0 flex-1 flex-col bg-background">
        {notice ? (
          <Alert aria-live="polite" className="rounded-none border-x-0 border-t-0 border-success/40 text-success"><AlertDescription>{notice}</AlertDescription></Alert>
        ) : null}
        {selectedPlaylist ? (
            <PlaylistDetail
              canControl={canControl}
              canPlayAlong={canPlayAlong}
              deleteItemId={deleteItemId}
              error={itemError}
              isLoading={isLoadingItems}
              items={items}
              createItemError={createItemError}
              isCreatingItem={isCreatingItem}
              isDeletingPlaylist={isDeletingPlaylist}
              onAddToQueue={onAddToQueue}
              onBack={handleBackToPlaylists}
              onCancelDeletePlaylist={() => setShowDeletePlaylist(false)}
              onConfirmDeletePlaylist={handleDeletePlaylist}
              onCreateItem={handleCreateItem}
              onDeleteItem={handleDeleteItem}
              onLoadMore={loadMoreItems}
              onPlay={onPlay}
              onPlayAlong={onPlayAlong}
              onRetry={() => setItemRefreshKey((current) => current + 1)}
              onSearchChange={(value) => {
                setItemSearch(value);
                setCreateItemError(null);
              }}
              onShowDeletePlaylist={() => setShowDeletePlaylist(true)}
              pagination={itemPagination}
              playlist={selectedPlaylist}
              search={itemSearch}
              showDeletePlaylist={showDeletePlaylist}
              t={t}
            />
        ) : (
          <>
            <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 max-w-3xl">
                <p className="font-mono text-xs text-secondary">{t("playlistsEyebrow")}</p>
                <h3 className="break-words text-xl font-semibold">
                  {t("playlistsTitle")}
                </h3>
                <p className="mt-1 max-w-2xl text-pretty text-sm text-muted-foreground">{t("playlistsCopy")}</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button onClick={() => setShowCreatePlaylist(true)} type="button">
                  {t("playlistCreateButton")}
                </Button>
              </div>
            </div>

            {showCreatePlaylist ? (
              <PlaylistCreateForm
                error={createPlaylistError}
                isSubmitting={isCreatingPlaylist}
                onCancel={() => {
                  setShowCreatePlaylist(false);
                  setCreatePlaylistError(null);
                }}
                onSubmit={handleCreatePlaylist}
                t={t}
              />
            ) : null}

            <div className="grid gap-2 border-b p-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <PlaylistToolbar label={t("playlistsSearchLabel")} onSearchChange={setPlaylistSearch} placeholder={t("playlistsSearchPlaceholder")} search={playlistSearch} />
              <ToggleGroup aria-label={t("playlistsFiltersAria")} className="max-w-full overflow-x-auto" onValueChange={(value) => { if (value) setPlaylistFilter(value as PlaylistFilter); }} type="single" value={playlistFilter} variant="outline">
                {playlistFilters.map((filter) => (
                  <ToggleGroupItem
                    key={filter.value}
                    value={filter.value}
                  >
                    {filter.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>

            <div className="min-w-0 flex-1 p-2 sm:p-3">
              {playlistError ? <PlaylistErrorState message={playlistError} onRetry={() => setPlaylistRefreshKey((current) => current + 1)} retryLabel={t("playlistsRetry")} title={t("playlistsErrorTitle")} /> : null}
              {!playlistError && isLoadingPlaylists ? <PlaylistSkeleton rows={6} /> : null}
              {!playlistError && !isLoadingPlaylists && visiblePlaylists.length === 0 ? (
                <PlaylistEmptyState
                  copy={hasPlaylistSearch ? t("playlistsNoSearchResultsCopy", { query: playlistSearch }) : t("playlistsEmptyDescription")}
                  title={hasPlaylistSearch ? t("playlistNoSearchResultsTitle") : t("playlistsEmptyTitle")}
                />
              ) : null}
              {!playlistError && !isLoadingPlaylists && visiblePlaylists.length > 0 ? (
                <>
                  <div className="grid content-start gap-2 sm:grid-cols-2 2xl:grid-cols-3">
                    {visiblePlaylists.map((playlist) => (
                      <PlaylistFolderCard
                        itemsLabel={t("playlistItemsLabel")}
                        key={playlist.id}
                        onOpen={handleOpenPlaylist}
                        playlist={playlist}
                        updatedLabel={t("playlistUpdatedLabel")}
                      />
                    ))}
                  </div>
                  {playlistPagination?.hasMore ? (
                    <div className="mt-5 flex justify-center">
                      <Button onClick={loadMorePlaylists} type="button">
                        {t("playlistLoadMore")}
                      </Button>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function buildPlaylistsUrl(search: string, offset: number) {
  const params = new URLSearchParams({ limit: String(playlistLimit), offset: String(offset) });

  if (search) {
    params.set("search", search);
  }

  return `/api/playlists?${params.toString()}`;
}

function buildItemsUrl(playlistId: string, search: string, offset: number) {
  const params = new URLSearchParams({ limit: String(itemLimit), offset: String(offset) });

  if (search) {
    params.set("search", search);
  }

  return `/api/playlists/${playlistId}/items?${params.toString()}`;
}

function filterPlaylists(playlists: PlaylistSummary[], filter: PlaylistFilter) {
  if (filter === "owned") {
    return playlists.filter((playlist) => playlist.access === "owner");
  }

  if (filter === "recent") {
    return [...playlists].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  return playlists;
}

function getPlaylistFilter(value: string | null): PlaylistFilter {
  return value === "owned" || value === "recent" ? value : "all";
}

function setQueryParam(params: URLSearchParams, key: string, value: string) {
  if (value) {
    params.set(key, value);
  } else {
    params.delete(key);
  }
}

async function fetchPlaylistJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  const data = (await response.json().catch(() => null)) as T | PlaylistApiErrorResponse | null;

  if (!response.ok || !data || (typeof data === "object" && "ok" in data && data.ok === false)) {
    throw new Error(getApiErrorMessage(data as PlaylistApiErrorResponse | null, response.status));
  }

  return data as T;
}

function getApiErrorMessage(data: PlaylistApiErrorResponse | null, status: number) {
  return data?.error?.message ?? data?.error?.code ?? `Playlist API returned HTTP ${status}`;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown playlist error";
}
