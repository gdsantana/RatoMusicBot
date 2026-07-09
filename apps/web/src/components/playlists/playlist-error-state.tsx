type PlaylistErrorStateProps = {
  message: string;
  onRetry: () => void;
  retryLabel: string;
  title: string;
};

export function PlaylistErrorState({ message, onRetry, retryLabel, title }: PlaylistErrorStateProps) {
  return (
    <div aria-live="polite" className="border border-[var(--danger)] bg-[rgba(255,43,214,0.08)] p-5">
      <p className="font-label text-xs uppercase tracking-[0.18em] text-[var(--danger)]">{title}</p>
      <p className="mt-3 text-sm leading-7 text-[var(--on-surface-muted)]">{message}</p>
      <button className="arcade-button mt-5 h-11 px-4 text-xs" onClick={onRetry} type="button">
        {retryLabel}
      </button>
    </div>
  );
}
