import { useState } from "react";
import type { useTranslations } from "next-intl";
import type { PlaylistVisibility } from "@/types/playlists";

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
      className="border-b border-[var(--outline-variant)] bg-[rgba(188,19,254,0.08)] p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit({ description: description.trim(), name: name.trim(), visibility });
      }}
    >
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px]">
        <label className="block min-w-0">
          <span className="font-label text-[0.62rem] uppercase tracking-[0.14em] text-[var(--primary)]">{t("playlistCreateNameLabel")} {t("requiredIndicator")}</span>
          <input
            className="mt-2 h-12 w-full border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 text-sm text-[var(--on-surface)] outline-none transition focus:border-[var(--secondary-container)] focus:ring-2 focus:ring-[rgba(0,251,251,0.22)]"
            disabled={isSubmitting}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("playlistCreateNamePlaceholder")}
            required
            value={name}
          />
        </label>

        <label className="block min-w-0">
          <span className="font-label text-[0.62rem] uppercase tracking-[0.14em] text-[var(--primary)]">{t("playlistCreateVisibilityLabel")}</span>
          <span className="relative mt-2 block">
            <select
              className="h-12 w-full appearance-none border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] py-0 pl-3 pr-10 text-sm text-[var(--on-surface)] outline-none transition focus:border-[var(--secondary-container)] focus:ring-2 focus:ring-[rgba(0,251,251,0.22)]"
              disabled={isSubmitting}
              onChange={(event) => setVisibility(event.target.value as PlaylistVisibility)}
              value={visibility}
            >
              <option value="private">{t("playlistCreateVisibilityPrivate")}</option>
              <option value="shared">{t("playlistCreateVisibilityShared")}</option>
            </select>
            <svg aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--on-surface)]" fill="none" viewBox="0 0 24 24">
              <path d="m7 10 5 5 5-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
            </svg>
          </span>
        </label>
      </div>

      <label className="mt-3 block min-w-0">
        <span className="font-label text-[0.62rem] uppercase tracking-[0.14em] text-[var(--primary)]">{t("playlistCreateDescriptionLabel")}</span>
        <textarea
          className="mt-2 min-h-24 w-full resize-y border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 py-3 text-sm text-[var(--on-surface)] outline-none transition placeholder:text-[var(--outline)] focus:border-[var(--secondary-container)] focus:ring-2 focus:ring-[rgba(0,251,251,0.22)]"
          disabled={isSubmitting}
          onChange={(event) => setDescription(event.target.value)}
          placeholder={t("playlistCreateDescriptionPlaceholder")}
          value={description}
        />
      </label>

      {error ? <p className="mt-3 text-sm text-[var(--danger)]" aria-live="polite">{error}</p> : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button className="arcade-button arcade-button-secondary h-11 px-4 text-xs" disabled={isSubmitting} onClick={onCancel} type="button">
          {t("playlistFormCancel")}
        </button>
        <button className="arcade-button h-11 px-4 text-xs disabled:opacity-45" disabled={isSubmitting || !name.trim()} type="submit">
          {isSubmitting ? t("buttons.loading") : t("playlistCreateSubmit")}
        </button>
      </div>
    </form>
  );
}
