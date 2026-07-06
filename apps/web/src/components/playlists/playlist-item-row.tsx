import type { PlaylistItem } from "@/types/playlists";

type PlaylistItemRowProps = {
  canControl: boolean;
  canDelete: boolean;
  isDeleting: boolean;
  item: PlaylistItem;
  labels: {
    addToQueue: string;
    addToQueueAria: string;
    deleteItem: string;
    deleteItemAria: string;
    durationFallback: string;
    play: string;
    playAria: string;
    thumbnailAlt: string;
  };
  onAddToQueue: (item: PlaylistItem) => void;
  onDelete: (item: PlaylistItem) => void;
  onPlay: (item: PlaylistItem) => void;
};

export function PlaylistItemRow({ canControl, canDelete, isDeleting, item, labels, onAddToQueue, onDelete, onPlay }: PlaylistItemRowProps) {
  return (
    <li className="grid min-w-0 gap-3 border border-[var(--outline-variant)] bg-[rgba(14,14,14,0.68)] p-3 transition hover:border-[rgba(0,251,251,0.35)] sm:grid-cols-[92px_minmax(0,1fr)_224px] sm:items-center">
      <div className="aspect-video overflow-hidden border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] sm:aspect-auto sm:h-16">
        <img className="h-full w-full object-cover" src={item.thumbnailUrl} alt={labels.thumbnailAlt} loading="lazy" />
      </div>

      <div className="min-w-0">
        <p className="font-label text-[0.58rem] uppercase tracking-[0.14em] text-[var(--outline)]">#{String(item.position + 1).padStart(2, "0")}</p>
        <h4 className="mt-1 line-clamp-2 text-sm font-bold uppercase leading-5 text-[var(--on-surface)]">{item.name}</h4>
        <p className="mt-1 text-xs text-[var(--on-surface-muted)]">{item.duration || labels.durationFallback}</p>
      </div>

      <div className="flex justify-end gap-2">
        <button className="arcade-button inline-flex h-10 w-10 items-center justify-center px-2 text-sm disabled:opacity-40" disabled={!canControl} onClick={() => onPlay(item)} type="button" aria-label={labels.playAria} title={labels.playAria}>
          <PlayIcon />
        </button>
        <button className="arcade-button arcade-button-secondary inline-flex h-10 w-10 items-center justify-center px-2 text-lg disabled:opacity-40" disabled={!canControl} onClick={() => onAddToQueue(item)} type="button" aria-label={labels.addToQueueAria} title={labels.addToQueueAria}>
          <PlusIcon />
        </button>
        {canDelete ? (
          <button className="inline-flex h-10 w-10 items-center justify-center border border-[rgba(248,113,113,0.45)] bg-[rgba(127,29,29,0.28)] px-2 text-sm text-[rgb(252,165,165)] transition hover:border-[rgba(248,113,113,0.8)] hover:bg-[rgba(127,29,29,0.42)] disabled:opacity-40" disabled={isDeleting} onClick={() => onDelete(item)} type="button" aria-label={labels.deleteItemAria} title={labels.deleteItem}>
            <TrashIcon />
          </button>
        ) : null}
      </div>
    </li>
  );
}

function PlayIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <path d="M8 5l10 7-10 7V5z" fill="currentColor" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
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
