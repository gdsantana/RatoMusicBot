type PlaylistToolbarProps = {
  label: string;
  onSearchChange: (value: string) => void;
  placeholder: string;
  search: string;
};

export function PlaylistToolbar({ label, onSearchChange, placeholder, search }: PlaylistToolbarProps) {
  return (
    <label className="relative block min-w-0">
      <span className="sr-only">{label}</span>
      <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        className="pl-8"
        onChange={(event) => onSearchChange(event.target.value)}
        placeholder={placeholder}
        type="search"
        value={search}
      />
    </label>
  );
}
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
