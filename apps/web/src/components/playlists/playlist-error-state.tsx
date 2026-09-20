type PlaylistErrorStateProps = {
  message: string;
  onRetry: () => void;
  retryLabel: string;
  title: string;
};

export function PlaylistErrorState({ message, onRetry, retryLabel, title }: PlaylistErrorStateProps) {
  return (
    <Alert aria-live="polite" variant="destructive">
      <AlertCircleIcon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      <Button className="mt-3 w-fit" onClick={onRetry} size="sm" type="button" variant="outline">
        {retryLabel}
      </Button>
    </Alert>
  );
}
import { AlertCircleIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
