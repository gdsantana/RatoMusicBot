import { useState } from "react";
import type { useTranslations } from "next-intl";

type DashboardTranslations = ReturnType<typeof useTranslations<"dashboard.control">>;

export type CreatePlaylistItemValues = {
  youtubeUrl: string;
};

type PlaylistItemFormProps = {
  error: string | null;
  isSubmitting: boolean;
  onCancel: () => void;
  onSubmit: (values: CreatePlaylistItemValues) => Promise<void>;
  t: DashboardTranslations;
};

export function PlaylistItemForm({ error, isSubmitting, onCancel, onSubmit, t }: PlaylistItemFormProps) {
  const [youtubeUrl, setYoutubeUrl] = useState("");

  return (
    <form
      className="border-b border-[var(--outline-variant)] bg-[rgba(0,251,251,0.07)] p-3 sm:p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit({ youtubeUrl: youtubeUrl.trim() });
      }}
    >
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <label className="block min-w-0">
          <span className="font-label text-[0.56rem] uppercase tracking-[0.14em] text-[var(--primary)]">{t("playlistItemUrlLabel")} {t("requiredIndicator")}</span>
          <input
            className="mt-2 h-10 w-full border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 text-xs text-[var(--on-surface)] outline-none transition focus:border-[var(--secondary-container)] focus:ring-2 focus:ring-[rgba(0,251,251,0.22)] sm:text-sm"
            disabled={isSubmitting}
            onChange={(event) => setYoutubeUrl(event.target.value)}
            placeholder={t("playlistItemUrlPlaceholder")}
            required
            type="url"
            value={youtubeUrl}
          />
          <span className="mt-2 block text-xs leading-5 text-[var(--on-surface-muted)]">{t("playlistItemMetadataHint")}</span>
        </label>

        <div className="flex gap-2 lg:pb-7">
          <button className="arcade-button arcade-button-secondary h-10 px-3 text-[0.58rem]" disabled={isSubmitting} onClick={onCancel} type="button">
            {t("playlistFormCancel")}
          </button>
          <button className="arcade-button h-10 px-3 text-[0.58rem] disabled:opacity-45" disabled={isSubmitting || !youtubeUrl.trim()} type="submit">
            {isSubmitting ? t("buttons.loading") : t("playlistItemSubmit")}
          </button>
        </div>
      </div>

      {error ? <p className="mt-2 text-xs text-[var(--danger)]" aria-live="polite">{error}</p> : null}
    </form>
  );
}
