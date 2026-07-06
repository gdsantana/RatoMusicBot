type PlaylistEmptyStateProps = {
  copy: string;
  title: string;
};

export function PlaylistEmptyState({ copy, title }: PlaylistEmptyStateProps) {
  return (
    <div className="grid min-h-64 place-items-center border border-dashed border-[var(--outline-variant)] bg-[rgba(14,14,14,0.52)] p-6 text-center">
      <div className="max-w-md">
        <div className="mx-auto grid h-16 w-20 place-items-center border border-[rgba(0,251,251,0.38)] bg-[var(--secondary-soft)] text-3xl text-[var(--secondary-container)] shadow-[0_0_18px_rgba(0,251,251,0.16)]" aria-hidden="true">
          <EmptyIcon />
        </div>
        <h4 className="font-display terminal-glow-text mt-5 text-2xl font-extrabold uppercase tracking-[-0.04em] text-[var(--secondary)]">{title}</h4>
        <p className="mt-3 text-sm leading-7 text-[var(--on-surface-muted)]">{copy}</p>
      </div>
    </div>
  );
}

function EmptyIcon() {
  return (
    <svg aria-hidden="true" className="h-8 w-8" fill="none" viewBox="0 0 24 24">
      <path d="M5 6.5h14v11H5v-11z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M8 10h8M8 14h5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
      <path d="M9 3.5h6l1.5 3h-9L9 3.5z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" />
    </svg>
  );
}
