import { ListPlusIcon, PlayIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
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
    <li className="grid min-w-0 gap-3 rounded-xl border bg-card p-3 transition-colors hover:bg-muted/30 sm:grid-cols-[92px_minmax(0,1fr)_auto] sm:items-center">
      <div className="aspect-video overflow-hidden rounded-lg border bg-muted sm:aspect-auto sm:h-16">
        <img className="h-full w-full -outline-offset-1 object-cover outline outline-1 outline-white/10" src={item.thumbnailUrl} alt={labels.thumbnailAlt} loading="lazy" />
      </div>
      <div className="min-w-0">
        <p className="font-mono text-xs text-muted-foreground">#{String(item.position + 1).padStart(2, "0")}</p>
        <h4 className="mt-1 line-clamp-2 text-sm font-medium leading-5">{item.name}</h4>
        <p className="mt-1 text-xs text-muted-foreground">{item.duration || labels.durationFallback}</p>
      </div>
      <div className="flex justify-end gap-2">
        <Button aria-label={labels.playAria} disabled={!canControl} onClick={() => onPlay(item)} size="icon" title={labels.playAria} type="button">
          <PlayIcon />
        </Button>
        <Button aria-label={labels.addToQueueAria} disabled={!canControl} onClick={() => onAddToQueue(item)} size="icon" title={labels.addToQueueAria} type="button" variant="secondary">
          <ListPlusIcon />
        </Button>
        {canDelete ? (
          <Button aria-label={labels.deleteItemAria} disabled={isDeleting} onClick={() => onDelete(item)} size="icon" title={labels.deleteItem} type="button" variant="destructive">
            <Trash2Icon />
          </Button>
        ) : null}
      </div>
    </li>
  );
}
