import { ListPlusIcon, PlayIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlaylistItem } from "@/types/playlists";

type PlaylistItemRowProps = {
  canControl: boolean;
  canPlayAlong: boolean;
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
    playAlongAria: string;
    thumbnailAlt: string;
  };
  onAddToQueue: (item: PlaylistItem) => void;
  onDelete: (item: PlaylistItem) => void;
  onPlay: (item: PlaylistItem) => void;
  onPlayAlong: (item: PlaylistItem) => void;
};

export function PlaylistItemRow({ canControl, canPlayAlong, canDelete, isDeleting, item, labels, onAddToQueue, onDelete, onPlay, onPlayAlong }: PlaylistItemRowProps) {
  return (
    <li className="grid min-w-0 grid-cols-[72px_minmax(0,1fr)] items-center gap-2 rounded-lg bg-card p-2 transition-colors hover:bg-muted/30 sm:grid-cols-[80px_minmax(0,1fr)_auto]">
      <div className="h-12 overflow-hidden rounded-md bg-muted sm:h-14">
        <img className="h-full w-full -outline-offset-1 object-cover outline outline-1 outline-white/10" src={item.thumbnailUrl} alt={labels.thumbnailAlt} loading="lazy" />
      </div>
      <div className="min-w-0">
        <p className="font-mono text-xs text-muted-foreground">#{String(item.position + 1).padStart(2, "0")}</p>
        <h4 className="line-clamp-2 break-words text-sm font-medium leading-5">{item.name}</h4>
        <p className="mt-1 text-xs text-muted-foreground">{item.duration || labels.durationFallback}</p>
      </div>
      <div className="col-span-2 flex justify-end gap-1.5 sm:col-span-1">
        <Button aria-label={labels.playAria} disabled={!canControl} onClick={() => onPlay(item)} size="icon" title={labels.playAria} type="button">
          <PlayIcon />
        </Button>
        {canPlayAlong ? <Button aria-label={labels.playAlongAria} disabled={!canControl} onClick={() => onPlayAlong(item)} size="icon" title={labels.playAlongAria} type="button" variant="outline"><PlusIcon /></Button> : null}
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
