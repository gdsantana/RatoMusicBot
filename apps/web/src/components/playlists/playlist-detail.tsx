import type { useTranslations } from "next-intl";
import type { PlaylistItem, PlaylistPagination, PlaylistSummary } from "@/types/playlists";
import { PlaylistBreadcrumb } from "./playlist-breadcrumb";
import { PlaylistEmptyState } from "./playlist-empty-state";
import { PlaylistErrorState } from "./playlist-error-state";
import { PlaylistItemForm, type CreatePlaylistItemValues } from "./playlist-item-form";
import { PlaylistItemRow } from "./playlist-item-row";
import { PlaylistSkeleton } from "./playlist-skeleton";
import { PlaylistToolbar } from "./playlist-toolbar";

type DashboardTranslations = ReturnType<typeof useTranslations<"dashboard.control">>;

type PlaylistDetailProps = {
  canControl: boolean;
  createItemError: string | null;
  deleteItemId: string | null;
  error: string | null;
  isCreatingItem: boolean;
  isDeletingPlaylist: boolean;
  isLoading: boolean;
  items: PlaylistItem[];
  onAddToQueue: (item: PlaylistItem) => void;
  onBack: () => void;
  onCancelCreateItem: () => void;
  onCancelDeletePlaylist: () => void;
  onCreateItem: (values: CreatePlaylistItemValues) => Promise<void>;
  onConfirmDeletePlaylist: () => void;
  onDeleteItem: (item: PlaylistItem) => void;
  onLoadMore: () => void;
  onPlay: (item: PlaylistItem) => void;
  onRetry: () => void;
  onSearchChange: (value: string) => void;
  onShowDeletePlaylist: () => void;
  onShowCreateItem: () => void;
  pagination: PlaylistPagination | null;
  playlist: PlaylistSummary;
  search: string;
  showDeletePlaylist: boolean;
  showCreateItem: boolean;
  t: DashboardTranslations;
};

export function PlaylistDetail({ canControl, createItemError, deleteItemId, error, isCreatingItem, isDeletingPlaylist, isLoading, items, onAddToQueue, onBack, onCancelCreateItem, onCancelDeletePlaylist, onConfirmDeletePlaylist, onCreateItem, onDeleteItem, onLoadMore, onPlay, onRetry, onSearchChange, onShowCreateItem, onShowDeletePlaylist, pagination, playlist, search, showCreateItem, showDeletePlaylist, t }: PlaylistDetailProps) {
  const hasSearch = search.trim().length > 0;
  const canEditPlaylist = playlist.access === "owner" || playlist.access === "editor";
  const canDeletePlaylist = playlist.access === "owner";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-[var(--outline-variant)] p-4">
        <PlaylistBreadcrumb onBack={onBack} playlist={playlist} rootLabel={t("playlistsBreadcrumbRoot")} />
        <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-end">
          <div className="min-w-0">
            <p className="font-label text-[0.62rem] uppercase tracking-[0.18em] text-[var(--secondary-container)]">{t("playlistDetailEyebrow")}</p>
            <h3 className="font-display terminal-glow-text mt-1 text-balance text-2xl font-extrabold uppercase tracking-[-0.04em] text-[var(--secondary)] sm:text-3xl">
              {playlist.name}
            </h3>
            <p className="mt-2 max-w-3xl text-xs leading-5 text-[var(--on-surface-muted)] sm:text-sm">{playlist.description || t("playlistNoDescription")}</p>
          </div>
          <div className="grid gap-2 border border-[rgba(0,251,251,0.3)] bg-[rgba(14,14,14,0.62)] p-3">
            <Meta label={t("playlistItemsLabel")} value={String(playlist.itemsCount)} />
            <Meta label={t("playlistAccessLabel")} value={playlist.access} />
            <Meta label={t("playlistVisibilityLabel")} value={playlist.visibility} />
          </div>
        </div>
      </div>

      <div className="grid gap-3 border-b border-[var(--outline-variant)] p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <PlaylistToolbar label={t("playlistItemsSearchLabel")} onSearchChange={onSearchChange} placeholder={t("playlistItemsSearchPlaceholder")} search={search} />
        <div className="flex flex-nowrap gap-2 overflow-x-auto">
          {canEditPlaylist ? (
            <button className="arcade-button inline-flex h-11 w-11 shrink-0 items-center justify-center px-2 text-lg" onClick={onShowCreateItem} type="button" aria-label={t("playlistAddItemButtonAria")} title={t("playlistAddItemButtonAria")}>
              <PlusIcon />
            </button>
          ) : null}
          {canDeletePlaylist ? (
            <button className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-[rgba(248,113,113,0.45)] bg-[rgba(127,29,29,0.28)] px-2 text-[rgb(252,165,165)] transition hover:border-[rgba(248,113,113,0.8)] hover:bg-[rgba(127,29,29,0.42)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(248,113,113,0.35)]" onClick={onShowDeletePlaylist} type="button" aria-label={t("playlistDeleteButtonAria", { name: playlist.name })} title={t("playlistDeleteButton")}>
              <TrashIcon />
            </button>
          ) : null}
          <button className="arcade-button arcade-button-secondary inline-flex h-11 w-11 shrink-0 items-center justify-center px-2 text-lg" onClick={onBack} type="button" aria-label={t("playlistBackToListAria")} title={t("playlistBackToListAria")}>
            <BackIcon />
          </button>
        </div>
      </div>

      {showCreateItem && canEditPlaylist ? (
        <PlaylistItemForm error={createItemError} isSubmitting={isCreatingItem} onCancel={onCancelCreateItem} onSubmit={onCreateItem} t={t} />
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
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
                    thumbnailAlt: t("playlistItemThumbnailAlt", { title: item.name }),
                  }}
                  onAddToQueue={onAddToQueue}
                  canDelete={canEditPlaylist}
                  isDeleting={deleteItemId === item.id}
                  onDelete={onDeleteItem}
                  onPlay={onPlay}
                />
              ))}
            </ul>
            {pagination?.hasMore ? (
              <div className="mt-5 flex justify-center">
                <button className="arcade-button h-11 px-5 text-xs" onClick={onLoadMore} type="button">
                  {t("playlistLoadMore")}
                </button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {showDeletePlaylist ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" role="presentation">
          <div aria-labelledby="delete-playlist-title" aria-modal="true" className="w-full max-w-lg border border-[rgba(248,113,113,0.55)] bg-[var(--surface-container-lowest)] p-5 shadow-[0_0_40px_rgba(127,29,29,0.36)]" role="dialog">
            <p className="font-label text-[0.62rem] uppercase tracking-[0.18em] text-[rgb(252,165,165)]">{t("playlistDeleteModalEyebrow")}</p>
            <h4 id="delete-playlist-title" className="font-display mt-2 text-2xl font-extrabold uppercase tracking-[-0.04em] text-[var(--on-surface)]">
              {t("playlistDeleteModalTitle", { name: playlist.name })}
            </h4>
            <p className="mt-3 text-sm leading-6 text-[var(--on-surface-muted)]">{t("playlistDeleteModalCopy", { count: playlist.itemsCount })}</p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button className="arcade-button arcade-button-secondary h-11 px-4 text-xs" disabled={isDeletingPlaylist} onClick={onCancelDeletePlaylist} type="button">
                {t("playlistDeleteModalCancel")}
              </button>
              <button className="h-11 border border-[rgba(248,113,113,0.6)] bg-[rgba(127,29,29,0.34)] px-4 font-label text-xs uppercase tracking-[0.12em] text-[rgb(252,165,165)] transition hover:border-[rgba(248,113,113,0.9)] hover:bg-[rgba(127,29,29,0.48)] disabled:opacity-50" disabled={isDeletingPlaylist} onClick={onConfirmDeletePlaylist} type="button">
                {isDeletingPlaylist ? t("playlistDeleteModalDeleting") : t("playlistDeleteModalConfirm")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PlusIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <path d="M9 5h6m-8 4h10m-9 0 .6 10h6.8L16 9M10 9v8m4-8v8" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
    </svg>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 py-2">
      <span className="font-label text-[0.58rem] uppercase tracking-[0.14em] text-[var(--outline)]">{label}</span>
      <span className="font-label truncate text-[0.62rem] uppercase tracking-[0.12em] text-[var(--secondary-container)]">{value}</span>
    </div>
  );
}
