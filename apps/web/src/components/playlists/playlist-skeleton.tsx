type PlaylistSkeletonProps = {
  rows?: number;
  variant?: "folders" | "items";
};

export function PlaylistSkeleton({ rows = 6, variant = "folders" }: PlaylistSkeletonProps) {
  if (variant === "items") {
    return (
      <div aria-hidden="true" className="grid gap-2">
        {Array.from({ length: rows }, (_, index) => (
          <div className="grid min-h-24 grid-cols-[76px_minmax(0,1fr)] gap-3 rounded-xl border bg-card p-3 sm:grid-cols-[88px_minmax(0,1fr)_190px]" key={index}>
            <Skeleton />
            <div className="grid content-center gap-3">
              <Skeleton className="h-3 w-4/5" />
              <Skeleton className="h-2 w-32" />
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <Skeleton className="h-8 flex-1" />
              <Skeleton className="h-8 flex-1" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="grid content-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: rows }, (_, index) => (
        <div className="min-h-44 rounded-xl border bg-card p-4" key={index}>
          <Skeleton className="h-3 w-16" />
          <Skeleton className="mt-8 h-5 w-4/5" />
          <Skeleton className="mt-4 h-3 w-full" />
          <Skeleton className="mt-2 h-3 w-2/3" />
        </div>
      ))}
    </div>
  );
}
import { Skeleton } from "@/components/ui/skeleton";
