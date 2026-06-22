import { getTranslations, setRequestLocale } from "next-intl/server";
import Image from "next/image";
import { type Locale, isLocale } from "@/i18n/routing";
import { getSafeNextPath } from "@/lib/site-url";
import ratLogo from "../../../../rato branco enhanced.png";

type LoginPageProps = {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{
    error?: string;
    next?: string;
  }>;
};

export default async function LoginPage({ params, searchParams }: LoginPageProps) {
  const { locale: rawLocale } = await params;
  const locale = (isLocale(rawLocale) ? rawLocale : "en") satisfies Locale;
  setRequestLocale(locale);

  const t = await getTranslations("login");
  const resolvedSearchParams = await searchParams;
  const next = getSafeNextPath(resolvedSearchParams?.next);

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-x-hidden bg-[var(--background)] px-4 py-10 text-[var(--on-surface)] md:px-10">
      <div className="crt-noise" />
      <div className="crt-scanlines" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_16%,rgba(188,19,254,0.22),transparent_30rem),radial-gradient(circle_at_78%_28%,rgba(0,251,251,0.12),transparent_28rem),linear-gradient(180deg,transparent,rgba(14,14,14,0.72)_76%)]" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 bg-[var(--primary-container)] opacity-10 blur-3xl" />

      <section className="crt-panel neon-purple-border corner-brackets relative z-10 w-full max-w-lg overflow-hidden">
        <div className="h-1 bg-[linear-gradient(90deg,var(--primary-container),var(--secondary-container))]" />

        <header className="flex items-center justify-between border-b border-[var(--primary-container)] bg-[var(--surface-container)] px-4 py-2">
          <span className="font-label text-xs font-semibold uppercase tracking-[0.18em] text-[var(--primary)]">{t("terminalAuth")}</span>
          <div aria-hidden="true" className="flex gap-2">
            <span className="h-3 w-3 bg-[var(--danger)]" />
            <span className="h-3 w-3 bg-[var(--tertiary-container)]" />
            <span className="h-3 w-3 bg-[var(--secondary-container)] shadow-[0_0_10px_var(--secondary-container)]" />
          </div>
        </header>

        <div className="relative p-6 text-center sm:p-8">
          <div className="relative mb-8 inline-block">
            <div className="absolute inset-0 bg-[var(--secondary-container)] opacity-20 blur-xl" />
            <div className="relative h-32 w-32 overflow-hidden border-2 border-[var(--secondary-container)] bg-black shadow-[0_0_18px_rgba(0,251,251,0.55)]">
              <Image alt={t("mascotAlt")} className="object-cover object-[50%_58%] mix-blend-screen" fill priority sizes="128px" src={ratLogo} />
            </div>
          </div>

          <p className="font-label cyan-glow-text text-xs uppercase tracking-[0.2em] text-[var(--secondary-container)]">{t("authRequired")}</p>
          <h1 className="font-display terminal-glow-text mt-3 text-balance text-3xl font-extrabold uppercase tracking-[-0.05em] text-[var(--secondary)] sm:text-4xl">
            {t("title")}<span className="cursor-blink text-[var(--primary)]">_</span>
          </h1>

          <p className="mx-auto mt-5 max-w-sm text-pretty text-sm leading-7 text-[var(--on-surface-muted)]">{t("copy")}</p>

          {resolvedSearchParams?.error ? (
            <div className="mt-6 border border-[rgba(255,180,171,0.55)] bg-[var(--danger-soft)] p-4 text-left text-sm text-[var(--danger)] shadow-[0_0_14px_rgba(255,180,171,0.16)]">
              <p className="font-label text-xs uppercase tracking-[0.18em]">{t("authError")}</p>
              <p className="mt-2 break-words">&gt; {resolvedSearchParams.error}</p>
            </div>
          ) : null}

          <form action="/auth/login" className="mt-7" method="post">
            <input name="locale" type="hidden" value={locale} />
            <input name="next" type="hidden" value={next} />
            <button className="arcade-button inline-flex min-h-14 w-full items-center justify-center gap-4 px-6 py-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-container)]" type="submit">
              <DiscordMark />
              <span>{t("continueWithDiscord")}</span>
            </button>
          </form>

          <div className="mt-7 border border-[var(--secondary-container)] bg-[var(--surface-container-highest)] p-4 text-left shadow-[0_0_12px_rgba(0,251,251,0.16)]">
            <span className="font-label block text-xs uppercase tracking-[0.18em] text-[var(--secondary-container)]">{t("permissionScopes")}</span>
            <div className="mt-3 flex flex-wrap gap-2">
              <ScopeChip label="identify" />
              <ScopeChip label="guilds" />
            </div>
          </div>

          <div className="mt-6 space-y-1 text-left font-mono text-xs leading-6 text-[var(--outline)]">
            <p><span className="text-[var(--secondary-container)]">&gt;</span> {t("oauthReady")}</p>
            <p><span className="text-[var(--secondary-container)]">&gt;</span> {t("providerLocked")}</p>
            <p><span className="text-[var(--secondary-container)]">&gt;</span> {t("redirectTarget")} <span className="text-[var(--primary)]">{next}</span></p>
          </div>
        </div>

        <footer className="flex flex-col gap-2 border-t border-[var(--primary-container)] bg-[var(--surface-container-highest)] px-4 py-3 font-mono text-xs text-[var(--outline)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span>auth.flow=<span className="text-[var(--primary-container)]">auth_code</span></span>
            <span>provider=<span className="text-[var(--tertiary)]">discord</span></span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span>state=<span className="text-[var(--secondary-container)]">protected</span></span>
            <span>sess=<span className="text-[var(--secondary-container)]">secure</span></span>
          </div>
        </footer>
      </section>
    </main>
  );
}

function ScopeChip({ label }: { label: string }) {
  return (
    <span className="border border-[var(--tertiary)] bg-[var(--surface-container-lowest)] px-2 py-1 font-mono text-sm text-[var(--tertiary)]">
      {label}
    </span>
  );
}

function DiscordMark() {
  return (
    <svg aria-hidden="true" className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24">
      <path d="M8.5 8.5c2.3-.8 4.7-.8 7 0m-8.2-2A13 13 0 015.2 16c2.1 1.5 4.2 2.1 6.8 2.1s4.7-.6 6.8-2.1a13 13 0 01-2.1-9.5A9.6 9.6 0 0014.5 5l-.4.8a10 10 0 00-4.2 0L9.5 5a9.6 9.6 0 00-2.2 1.5z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
      <path d="M9.5 13h.01M14.5 13h.01" stroke="currentColor" strokeLinecap="round" strokeWidth="2.6" />
    </svg>
  );
}
