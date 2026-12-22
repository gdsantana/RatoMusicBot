import type { useTranslations } from "next-intl";
import type { PlaylistItem, PlaylistPagination, PlaylistSummary } from "@/types/playlists";
import { ArrowLeftIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PlaylistBreadcrumb } from "./playlist-breadcrumb";
import { PlaylistEmptyState } from "./playlist-empty-state";
import { PlaylistErrorState } from "./playlist-error-state";
import { PlaylistItemRow } from "./playlist-item-row";
import { PlaylistSkeleton } from "./playlist-skeleton";
import { PlaylistToolbar } from "./playlist-toolbar";

type DashboardTranslations = ReturnType<typeof useTranslations<"dashboard.control">>;

type PlaylistDetailProps = {
  canControl: boolean;
  canPlayAlong: boolean;
  createItemError: string | null;
  deleteItemId: string | null;
  error: string | null;
  isCreatingItem: boolean;
  isDeletingPlaylist: boolean;
  isLoading: boolean;
  items: PlaylistItem[];
  onAddToQueue: (item: PlaylistItem) => void;
  onBack: () => void;
  onCancelDeletePlaylist: () => void;
  onCreateItem: () => void;
  onConfirmDeletePlaylist: () => void;
  onDeleteItem: (item: PlaylistItem) => void;
  onLoadMore: () => void;
  onPlay: (item: PlaylistItem) => void;
  onPlayAlong: (item: PlaylistItem) => void;
  onRetry: () => void;
  onSearchChange: (value: string) => void;
  onShowDeletePlaylist: () => void;
  pagination: PlaylistPagination | null;
  playlist: PlaylistSummary;
  search: string;
  showDeletePlaylist: boolean;
  t: DashboardTranslations;
};

export function PlaylistDetail({ canControl, canPlayAlong, createItemError, deleteItemId, error, isCreatingItem, isDeletingPlaylist, isLoading, items, onAddToQueue, onBack, onCancelDeletePlaylist, onConfirmDeletePlaylist, onCreateItem, onDeleteItem, onLoadMore, onPlay, onPlayAlong, onRetry, onSearchChange, onShowDeletePlaylist, pagination, playlist, search, showDeletePlaylist, t }: PlaylistDetailProps) {
  const hasSearch = search.trim().length > 0;
  const canEditPlaylist = playlist.access === "owner" || playlist.access === "editor";
  const canDeletePlaylist = playlist.access === "owner";

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="border-b p-3">
        <PlaylistBreadcrumb onBack={onBack} playlist={playlist} rootLabel={t("playlistsBreadcrumbRoot")} />
        <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0">
            <p className="font-mono text-xs text-secondary">{t("playlistDetailEyebrow")}</p>
            <h3 className="break-words text-xl font-semibold">
              {playlist.name}
            </h3>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{playlist.description || t("playlistNoDescription")}</p>
          </div>
          <Card className="grid grid-cols-3 gap-2 bg-transparent p-0 ring-0 sm:grid-cols-1 sm:gap-1">
            <Meta label={t("playlistItemsLabel")} value={String(playlist.itemsCount)} />
            <Meta label={t("playlistAccessLabel")} value={playlist.access} />
            <Meta label={t("playlistVisibilityLabel")} value={playlist.visibility} />
          </Card>
        </div>
      </div>

      <div className="grid gap-2 border-b p-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <PlaylistToolbar label={t("playlistItemsSearchLabel")} onSearchChange={onSearchChange} placeholder={t("playlistItemsSearchPlaceholder")} search={search} />
        <div className="flex flex-nowrap gap-2 overflow-x-auto">
          {canEditPlaylist ? (
            <Button disabled={isCreatingItem || !search.trim()} onClick={onCreateItem} size="icon" type="button" aria-label={t("playlistAddItemButtonAria")} title={t("playlistAddItemButtonAria")}><PlusIcon /></Button>
          ) : null}
          {canDeletePlaylist ? (
            <Button onClick={onShowDeletePlaylist} size="icon" type="button" variant="destructive" aria-label={t("playlistDeleteButtonAria", { name: playlist.name })} title={t("playlistDeleteButton")}><Trash2Icon /></Button>
          ) : null}
          <Button onClick={onBack} size="icon" type="button" variant="secondary" aria-label={t("playlistBackToListAria")} title={t("playlistBackToListAria")}><ArrowLeftIcon /></Button>
        </div>
        {createItemError ? <p className="text-xs text-destructive-foreground sm:col-span-2" aria-live="polite">{createItemError}</p> : null}
      </div>

      <div className="min-w-0 flex-1 p-2 sm:p-3">
        {error ? <PlaylistErrorState message={error} onRetry={onRetry} retryLabel={t("playlistsRetry")} title={t("playlistsErrorTitle")} /> : null}
        {!error && isLoading ? <PlaylistSkeleton rows={5} variant="items" /> : null}
        {!error && !isLoading && items.length === 0 ? (
          <PlaylistEmptyState
            copy={hasSearch ? t("playlistItemsNoSearchResultsCopy", { query: search }) : t("playlistEmptyDescription")}
            title={hasSearch ? t("playlistNoSearchResultsTitle") : t("playlistEmptyTitle")}
          />
        ) : null}
        {!error && !isLoading && items.length > 0 ? (
          <>
            <ul className="grid gap-2">
              {items.map((item) => (
                <PlaylistItemRow
                  canControl={canControl}
                  canPlayAlong={canPlayAlong}
                  item={item}
                  key={item.id}
                  labels={{
                    addToQueue: t("playlistAddToQueue"),
                    addToQueueAria: t("playlistAddToQueueAria", { title: item.name }),
                    deleteItem: t("playlistDeleteItem"),
                    deleteItemAria: t("playlistDeleteItemAria", { title: item.name }),
                    durationFallback: t("playlistDurationFallback"),
                    play: t("playlistPlayItem"),
                    playAria: t("playlistPlayItemAria", { title: item.name }),
                    playAlongAria: t("playlistPlayAlongAria", { title: item.name }),
                    thumbnailAlt: t("playlistItemThumbnailAlt", { title: item.name }),
                  }}
                  onAddToQueue={onAddToQueue}
                  canDelete={canEditPlaylist}
                  isDeleting={deleteItemId === item.id}
                  onDelete={onDeleteItem}
                  onPlay={onPlay}
                  onPlayAlong={onPlayAlong}
                />
              ))}
            </ul>
            {pagination?.hasMore ? (
              <div className="mt-5 flex justify-center">
                <Button onClick={onLoadMore} type="button">
                  {t("playlistLoadMore")}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      <AlertDialog open={showDeletePlaylist} onOpenChange={(open) => { if (!open) onCancelDeletePlaylist(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <p className="font-mono text-xs text-destructive">{t("playlistDeleteModalEyebrow")}</p>
            <AlertDialogTitle>{t("playlistDeleteModalTitle", { name: playlist.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("playlistDeleteModalCopy", { count: playlist.itemsCount })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingPlaylist}>{t("playlistDeleteModalCancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={isDeletingPlaylist} onClick={onConfirmDeletePlaylist} variant="destructive">
              {isDeletingPlaylist ? t("playlistDeleteModalDeleting") : t("playlistDeleteModalConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="truncate font-mono text-xs text-secondary">{value}</span>
    </div>
  );
}
