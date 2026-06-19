import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  defaultLocale: "en",
  localePrefix: "as-needed",
  locales: ["en", "pt", "es"],
});

export type Locale = (typeof routing.locales)[number];

export function isLocale(value: string | null | undefined): value is Locale {
  return routing.locales.includes(value as Locale);
}

export function localizePath(path: string, locale: Locale): string {
  if (locale === routing.defaultLocale) {
    return path;
  }

  return `/${locale}${path === "/" ? "" : path}`;
}

export function stripLocalePrefix(pathname: string): string {
  const [, maybeLocale, ...rest] = pathname.split("/");

  if (isLocale(maybeLocale)) {
    return `/${rest.join("/")}`.replace(/\/$/, "") || "/";
  }

  return pathname;
}
