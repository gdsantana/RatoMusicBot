import { getTranslations, setRequestLocale } from "next-intl/server";
import Link from "next/link";
import { type Locale, isLocale, localizePath } from "@/i18n/routing";

type AccessDeniedPageProps = {
  params: Promise<{ locale: string }>;
};

export default async function AccessDeniedPage({ params }: AccessDeniedPageProps) {
  const { locale: rawLocale } = await params;
  const locale = (isLocale(rawLocale) ? rawLocale : "en") satisfies Locale;
  setRequestLocale(locale);

  const t = await getTranslations("accessDenied");

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-x-hidden bg-[var(--background)] px-4 py-10 text-[var(--on-surface)] md:px-10">
      <div className="crt-noise" />
      <div className="crt-scanlines" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_16%,rgba(255,180,171,0.18),transparent_30rem),radial-gradient(circle_at_78%_28%,rgba(0,251,251,0.12),transparent_28rem),linear-gradient(180deg,transparent,rgba(14,14,14,0.72)_76%)]" />

      <section className="crt-panel neon-purple-border corner-brackets relative z-10 w-full max-w-xl overflow-hidden">
        <div className="h-1 bg-[linear-gradient(90deg,var(--danger),var(--secondary-container))]" />

        <header className="flex items-center justify-between border-b border-[var(--primary-container)] bg-[var(--surface-container)] px-4 py-2">
          <span className="font-label text-xs font-semibold uppercase tracking-[0.18em] text-[var(--danger)]">{t("eyebrow")}</span>
          <span className="font-mono text-xs text-[var(--outline)]">403</span>
        </header>

        <div className="p-6 text-center sm:p-8">
          <p className="font-label text-xs uppercase tracking-[0.2em] text-[var(--secondary-container)]">{t("status")}</p>
          <h1 className="font-display terminal-glow-text mt-3 text-balance text-3xl font-extrabold uppercase tracking-[-0.05em] text-[var(--secondary)] sm:text-4xl">
            {t("title")}<span className="cursor-blink text-[var(--primary)]">_</span>
          </h1>
          <p className="mx-auto mt-5 max-w-md text-pretty text-sm leading-7 text-[var(--on-surface-muted)]">{t("copy")}</p>

          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <Link className="arcade-button arcade-button-secondary inline-flex min-h-12 items-center justify-center px-5 py-3 text-xs" href={localizePath("/", locale)}>
              {t("home")}
            </Link>
            <form action={`/auth/logout?locale=${locale}`} method="post">
              <button className="arcade-button inline-flex min-h-12 w-full items-center justify-center px-5 py-3 text-xs" type="submit">
                {t("logout")}
              </button>
            </form>
          </div>
        </div>

        <footer className="border-t border-[var(--primary-container)] bg-[var(--surface-container-highest)] px-4 py-3 font-mono text-xs text-[var(--outline)]">
          <p><span className="text-[var(--danger)]">&gt;</span> {t("footer")}</p>
        </footer>
      </section>
    </main>
  );
}
