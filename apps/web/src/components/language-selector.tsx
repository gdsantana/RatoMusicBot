"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { type Locale, routing } from "@/i18n/routing";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const labels: Record<Locale, string> = {
  en: "En",
  es: "Es",
  pt: "Pt",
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
    <Select disabled={isPending} onValueChange={handleChange} value={locale}>
      <SelectTrigger aria-label={t("label")} className="w-20 font-mono uppercase" size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        {routing.locales.map((item) => (
          <SelectItem className="uppercase" key={item} value={item}>
            {labels[item]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
