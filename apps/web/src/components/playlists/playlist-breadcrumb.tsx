import type { PlaylistSummary } from "@/types/playlists";
import { ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type PlaylistBreadcrumbProps = {
  onBack: () => void;
  playlist: PlaylistSummary | null;
  rootLabel: string;
};

export function PlaylistBreadcrumb({ onBack, playlist, rootLabel }: PlaylistBreadcrumbProps) {
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
      <Button onClick={onBack} size="sm" type="button" variant="ghost">
        {rootLabel}
      </Button>
      {playlist ? (
        <>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
          <span aria-current="page" className="min-w-0 truncate font-mono text-primary">
            {playlist.name}
          </span>
        </>
      ) : null}
    </nav>
  );
}
