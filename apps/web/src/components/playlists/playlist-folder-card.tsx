import type { PlaylistSummary } from "@/types/playlists";
import { FolderIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

type PlaylistFolderCardProps = {
  itemsLabel: string;
  onOpen: (playlist: PlaylistSummary) => void;
  /** The user is about to open the playlist. */
  onPrefetch: () => void;
  playlist: PlaylistSummary;
  updatedLabel: string;
};

export function PlaylistFolderCard({ itemsLabel, onOpen, onPrefetch, playlist, updatedLabel }: PlaylistFolderCardProps) {
  return (
    <Card
      className="interactive-card min-h-48 cursor-pointer hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => onOpen(playlist)}
      onFocus={onPrefetch}
      onPointerEnter={onPrefetch}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") onOpen(playlist);
      }}
      role="button"
      tabIndex={0}
    >
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary" aria-hidden="true">
            <FolderIcon className="size-5" />
          </div>
        <div className="flex shrink-0 gap-2">
            <Badge variant="secondary">{playlist.access}</Badge>
            <Badge variant="outline">{playlist.visibility}</Badge>
        </div>
        </div>
        <CardTitle className="line-clamp-2 text-xl">{playlist.name}</CardTitle>
      </CardHeader>
      <CardContent className="line-clamp-2 min-h-10 text-sm text-muted-foreground">
        {playlist.description || updatedLabel}
      </CardContent>
      <CardFooter className="mt-auto justify-between gap-3 text-xs">
        <span className="font-mono text-secondary">
          {itemsLabel}: {playlist.itemsCount}
        </span>
        <span className="truncate font-mono text-muted-foreground">
          {formatDate(playlist.updatedAt)}
        </span>
      </CardFooter>
    </Card>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "--" : date.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
}
