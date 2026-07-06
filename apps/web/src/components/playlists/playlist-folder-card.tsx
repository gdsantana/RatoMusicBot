import type { PlaylistSummary } from "@/types/playlists";

type PlaylistFolderCardProps = {
  itemsLabel: string;
  onOpen: (playlist: PlaylistSummary) => void;
  playlist: PlaylistSummary;
  updatedLabel: string;
};

export function PlaylistFolderCard({ itemsLabel, onOpen, playlist, updatedLabel }: PlaylistFolderCardProps) {
  return (
    <button
      className="group min-h-48 min-w-0 border border-[var(--outline-variant)] bg-[rgba(14,14,14,0.72)] p-4 text-left transition hover:border-[var(--primary-container)] hover:bg-[rgba(188,19,254,0.08)] focus:outline-none focus:ring-2 focus:ring-[rgba(188,19,254,0.34)] active:scale-[0.99]"
      onClick={() => onOpen(playlist)}
      type="button"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="grid h-12 w-16 place-items-center border border-[rgba(188,19,254,0.42)] bg-[rgba(188,19,254,0.12)] text-3xl text-[var(--primary)] shadow-[0_0_16px_rgba(188,19,254,0.14)]" aria-hidden="true">
          <FolderIcon />
        </div>
        <div className="flex shrink-0 gap-2">
          <Badge>{playlist.access}</Badge>
          <Badge>{playlist.visibility}</Badge>
        </div>
      </div>

      <h4 className="font-display terminal-glow-text mt-5 line-clamp-2 text-2xl font-extrabold uppercase tracking-[-0.04em] text-[var(--primary)] group-hover:text-[var(--secondary)]">
        {playlist.name}
      </h4>
      <p className="mt-2 line-clamp-2 min-h-10 text-xs leading-5 text-[var(--on-surface-muted)]">
        {playlist.description || updatedLabel}
      </p>
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--outline-variant)] pt-3">
        <span className="font-label text-[0.62rem] uppercase tracking-[0.14em] text-[var(--secondary-container)]">
          {itemsLabel}: {playlist.itemsCount}
        </span>
        <span className="font-label truncate text-[0.58rem] uppercase tracking-[0.12em] text-[var(--outline)]">
          {formatDate(playlist.updatedAt)}
        </span>
      </div>
    </button>
  );
}

function Badge({ children }: { children: string }) {
  return (
    <span className="font-label border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-2 py-1 text-[0.54rem] uppercase tracking-[0.12em] text-[var(--on-surface-muted)]">
      {children}
    </span>
  );
}

function FolderIcon() {
  return (
    <svg aria-hidden="true" className="h-7 w-7" fill="none" viewBox="0 0 24 24">
      <path d="M3.5 7.5h6l1.8 2h9.2v7.8a2.2 2.2 0 01-2.2 2.2H5.7a2.2 2.2 0 01-2.2-2.2V7.5z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M3.5 7.5V6.7a2.2 2.2 0 012.2-2.2h3.7l2 2.2h5.9a2.2 2.2 0 012.2 2.2v.6" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "--" : date.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
}
