import { useState } from "react";
import type { useTranslations } from "next-intl";
import type { PlaylistVisibility } from "@/types/playlists";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type DashboardTranslations = ReturnType<typeof useTranslations<"dashboard.control">>;

export type CreatePlaylistValues = {
  description: string;
  name: string;
  visibility: PlaylistVisibility;
};

type PlaylistCreateFormProps = {
  error: string | null;
  isSubmitting: boolean;
  onCancel: () => void;
  onSubmit: (values: CreatePlaylistValues) => Promise<void>;
  t: DashboardTranslations;
};

export function PlaylistCreateForm({ error, isSubmitting, onCancel, onSubmit, t }: PlaylistCreateFormProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<PlaylistVisibility>("private");

  return (
    <form
      className="border-b bg-accent/5 p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit({ description: description.trim(), name: name.trim(), visibility });
      }}
    >
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px]">
        <Field>
          <FieldLabel htmlFor="playlist-name">{t("playlistCreateNameLabel")} {t("requiredIndicator")}</FieldLabel>
          <Input
            disabled={isSubmitting}
            id="playlist-name"
            onChange={(event) => setName(event.target.value)}
            placeholder={t("playlistCreateNamePlaceholder")}
            required
            value={name}
          />
        </Field>

        <Field>
          <FieldLabel>{t("playlistCreateVisibilityLabel")}</FieldLabel>
          <Select disabled={isSubmitting} onValueChange={(value) => setVisibility(value as PlaylistVisibility)} value={visibility}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="private">{t("playlistCreateVisibilityPrivate")}</SelectItem>
              <SelectItem value="shared">{t("playlistCreateVisibilityShared")}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>

      <Field className="mt-3">
        <FieldLabel htmlFor="playlist-description">{t("playlistCreateDescriptionLabel")}</FieldLabel>
        <Textarea
          disabled={isSubmitting}
          id="playlist-description"
          onChange={(event) => setDescription(event.target.value)}
          placeholder={t("playlistCreateDescriptionPlaceholder")}
          value={description}
        />
      </Field>

      {error ? <FieldError className="mt-3" aria-live="polite">{error}</FieldError> : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button disabled={isSubmitting} onClick={onCancel} type="button" variant="secondary">
          {t("playlistFormCancel")}
        </Button>
        <Button disabled={isSubmitting || !name.trim()} type="submit">
          {isSubmitting ? t("buttons.loading") : t("playlistCreateSubmit")}
        </Button>
      </div>
    </form>
  );
}
