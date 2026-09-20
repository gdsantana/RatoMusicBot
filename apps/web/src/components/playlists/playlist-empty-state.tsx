import { ListMusicIcon } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type PlaylistEmptyStateProps = {
  copy: string;
  title: string;
};

export function PlaylistEmptyState({ copy, title }: PlaylistEmptyStateProps) {
  return (
    <Card className="grid min-h-64 place-items-center border-dashed text-center">
      <CardHeader className="max-w-md place-items-center">
        <div className="grid size-12 place-items-center rounded-lg bg-secondary/10 text-secondary" aria-hidden="true">
          <ListMusicIcon className="size-6" />
        </div>
        <CardTitle className="mt-3 text-xl">{title}</CardTitle>
        <CardDescription>{copy}</CardDescription>
      </CardHeader>
    </Card>
  );
}
