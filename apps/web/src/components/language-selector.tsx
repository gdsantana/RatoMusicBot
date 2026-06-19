"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { type Locale, routing } from "@/i18n/routing";

const labels: Record<Locale, string> = {
  en: "English",
  es: "Español",
  pt: "Português",
};

export function LanguageSelector() {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("language");
  const [isPending, startTransition] = useTransition();

  function handleChange(nextLocale: string) {
    startTransition(() => {
      router.replace(pathname, { locale: nextLocale as Locale });
    });
  }

  return (
    <label className="font-label flex items-center gap-2 border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 py-2 text-[0.68rem] uppercase tracking-[0.14em] text-[var(--on-surface-muted)]">
      <span className="hidden sm:inline">{t("label")}</span>
      <select
        aria-label={t("label")}
        className="bg-transparent text-[var(--secondary-container)] outline-none disabled:opacity-60"
        disabled={isPending}
        onChange={(event) => handleChange(event.target.value)}
        value={locale}
      >
        {routing.locales.map((item) => (
          <option className="bg-[var(--surface)] text-[var(--on-surface)]" key={item} value={item}>
            {labels[item]}
          </option>
        ))}
      </select>
    </label>
  );
}
