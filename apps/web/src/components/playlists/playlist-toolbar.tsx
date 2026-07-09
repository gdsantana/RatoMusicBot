type PlaylistToolbarProps = {
  label: string;
  onSearchChange: (value: string) => void;
  placeholder: string;
  search: string;
};

export function PlaylistToolbar({ label, onSearchChange, placeholder, search }: PlaylistToolbarProps) {
  return (
    <label className="block min-w-0">
      <span className="sr-only">{label}</span>
      <div className="flex h-12 min-w-0 items-center border border-[var(--secondary-container)] bg-[rgba(14,14,14,0.74)] px-3 shadow-[0_0_8px_rgba(0,251,251,0.12)] transition focus-within:ring-2 focus-within:ring-[rgba(0,251,251,0.22)]">
        <span className="font-label text-[var(--secondary-container)]" aria-hidden="true">&gt;</span>
        <input
          className="font-label ml-3 h-full w-full min-w-0 bg-transparent text-xs uppercase tracking-[0.08em] text-[var(--on-surface)] outline-none placeholder:text-[var(--outline)]"
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={placeholder}
          type="search"
          value={search}
        />
      </div>
    </label>
  );
}
