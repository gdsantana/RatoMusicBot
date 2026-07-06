import type { PlaylistSummary } from "@/types/playlists";

type PlaylistBreadcrumbProps = {
  onBack: () => void;
  playlist: PlaylistSummary | null;
  rootLabel: string;
};

export function PlaylistBreadcrumb({ onBack, playlist, rootLabel }: PlaylistBreadcrumbProps) {
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-xs text-[var(--on-surface-muted)]">
      <button
        className="font-label shrink-0 uppercase tracking-[0.14em] text-[var(--secondary-container)] transition hover:text-[var(--secondary)] focus:outline-none focus:ring-2 focus:ring-[rgba(0,251,251,0.28)]"
        onClick={onBack}
        type="button"
      >
        {rootLabel}
      </button>
      {playlist ? (
        <>
          <span aria-hidden="true" className="text-[var(--outline)]">/</span>
          <span aria-current="page" className="font-label min-w-0 truncate uppercase tracking-[0.12em] text-[var(--primary)]">
            {playlist.name}
          </span>
        </>
      ) : null}
    </nav>
  );
}
