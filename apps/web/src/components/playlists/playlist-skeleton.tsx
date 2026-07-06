type PlaylistSkeletonProps = {
  rows?: number;
  variant?: "folders" | "items";
};

export function PlaylistSkeleton({ rows = 6, variant = "folders" }: PlaylistSkeletonProps) {
  if (variant === "items") {
    return (
      <div aria-hidden="true" className="grid gap-2">
        {Array.from({ length: rows }, (_, index) => (
          <div className="grid min-h-24 animate-pulse grid-cols-[76px_minmax(0,1fr)] gap-3 border border-[var(--outline-variant)] bg-[rgba(14,14,14,0.58)] p-3 sm:grid-cols-[88px_minmax(0,1fr)_190px]" key={index}>
            <div className="bg-[var(--surface-container-highest)]" />
            <div className="grid content-center gap-3">
              <div className="h-3 w-4/5 bg-[var(--surface-container-highest)]" />
              <div className="h-2 w-32 bg-[var(--surface-container-highest)]" />
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <div className="h-10 flex-1 bg-[var(--surface-container-highest)]" />
              <div className="h-10 flex-1 bg-[var(--surface-container-highest)]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="grid content-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: rows }, (_, index) => (
        <div className="min-h-44 animate-pulse border border-[var(--outline-variant)] bg-[rgba(14,14,14,0.58)] p-4" key={index}>
          <div className="h-3 w-16 bg-[var(--surface-container-highest)]" />
          <div className="mt-8 h-5 w-4/5 bg-[var(--surface-container-highest)]" />
          <div className="mt-4 h-3 w-full bg-[var(--surface-container-highest)]" />
          <div className="mt-2 h-3 w-2/3 bg-[var(--surface-container-highest)]" />
        </div>
      ))}
    </div>
  );
}
