import { getTranslations, setRequestLocale } from "next-intl/server";
import Image from "next/image";
import { redirect } from "next/navigation";
import { BotStatusCard } from "@/components/bot-status-card";
import { DashboardControlPanel } from "@/components/dashboard-control-panel";
import { hasPlatformAccess } from "@/lib/auth/permissions";
import { Link } from "@/i18n/navigation";
import { type Locale, isLocale, localizePath } from "@/i18n/routing";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import ratLogo from "../../../../rato branco enhanced.png";

type DashboardPageProps = {
  params: Promise<{ locale: string }>;
};

function getDisplayName(userMetadata: Record<string, unknown>, fallback: string | null | undefined, defaultName: string) {
  const name = userMetadata.full_name ?? userMetadata.name ?? userMetadata.user_name ?? userMetadata.preferred_username;

  return typeof name === "string" && name.trim() ? name : fallback ?? defaultName;
}

export default async function DashboardPage({ params }: DashboardPageProps) {
  const { locale: rawLocale } = await params;
  const locale = (isLocale(rawLocale) ? rawLocale : "en") satisfies Locale;
  setRequestLocale(locale);

  const t = await getTranslations("dashboard");
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(localizePath("/login?next=/dashboard", locale));
  }

  if (!(await hasPlatformAccess(supabase, user.id))) {
    redirect(localizePath("/access-denied", locale));
  }

  const displayName = getDisplayName(user.user_metadata, user.email, t("fallbackUser"));

  return (
    <main className="dashboard-crt relative min-h-screen overflow-x-hidden bg-[var(--background)] text-[var(--on-surface)]">
      <div className="crt-noise" />
      <div className="crt-scanlines" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_16%_12%,rgba(188,19,254,0.24),transparent_30rem),radial-gradient(circle_at_86%_18%,rgba(0,251,251,0.13),transparent_28rem),linear-gradient(180deg,transparent,rgba(14,14,14,0.76)_72%)]" />

      <header className="relative z-50 border-b border-[var(--primary-container)] bg-[rgba(19,19,19,0.94)] shadow-[0_0_10px_rgba(188,19,254,0.28)]">
        <div className="mx-auto flex min-h-14 max-w-[1536px] items-center justify-between gap-3 px-3 py-2 md:px-10">
          <Link className="group flex min-w-0 items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-container)]" href="/">
            <span className="relative h-9 w-9 shrink-0 overflow-hidden border border-[var(--secondary-container)] bg-black shadow-[0_0_12px_rgba(0,251,251,0.38)] md:h-10 md:w-10">
              <Image alt="RatoMusicBot" className="object-cover object-[50%_58%] transition-transform duration-200 group-hover:scale-105" fill priority sizes="40px" src={ratLogo} />
            </span>
            <span className="min-w-0">
              <span className="font-display terminal-glow-text block truncate text-sm font-extrabold uppercase tracking-[-0.04em] text-[var(--primary)] md:text-lg">RatoMusicBot</span>
              <span className="font-label block truncate text-[0.56rem] uppercase tracking-[0.18em] text-[var(--secondary-container)] md:text-[0.6rem]">{t("brandTagline")}</span>
            </span>
          </Link>

          <div className="flex min-w-0 shrink-0 items-center justify-end gap-2 md:gap-4">
            <BotStatusCard variant="compact" />
            <div className="hidden min-w-0 max-w-[220px] border-l border-[var(--outline-variant)] pl-4 md:block">
              <p className="font-label truncate text-[0.64rem] uppercase leading-none tracking-[0.12em] text-[var(--secondary-container)]">{t("connectedAs", { name: displayName })}</p>
              <p className="font-label mt-1 truncate text-[0.55rem] uppercase leading-none tracking-[0.16em] text-[var(--outline)]">{t("authenticated")}</p>
            </div>
            <form action={`/auth/logout?locale=${locale}`} method="post">
              <button
                aria-label={t("logoutAria")}
                className="flex h-10 w-10 items-center justify-center border border-[var(--primary-container)] bg-[var(--surface)] text-[var(--primary)] shadow-[0_0_8px_rgba(188,19,254,0.26)] transition duration-150 hover:border-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] hover:shadow-[0_0_12px_rgba(255,180,171,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-container)] active:scale-95"
                title={t("logout")}
                type="submit"
              >
                <span className="sr-only">{t("logout")}</span>
                <svg aria-hidden="true" className="h-[18px] w-[18px]" fill="none" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path d="M12 3v8" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
                  <path d="M7.05 6.75a8 8 0 1 0 9.9 0" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
                </svg>
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto flex w-full max-w-[1536px] flex-col gap-6 px-4 py-6 md:px-10 md:py-8">
        <section className="crt-panel corner-brackets neon-purple-border p-4 sm:p-5" aria-labelledby="dashboard-title">
          <p className="font-label text-[0.62rem] uppercase tracking-[0.18em] text-[var(--secondary-container)]">{t("eyebrow")}</p>
          <div className="mt-2 grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div className="min-w-0">
              <h1 id="dashboard-title" className="font-display terminal-glow-text text-balance text-3xl font-extrabold uppercase tracking-[-0.05em] text-[var(--secondary)] sm:text-4xl">
                {t("title")}
              </h1>
              <p className="mt-3 max-w-3xl text-pretty text-sm leading-7 text-[var(--on-surface-muted)] sm:text-base">{t("intro")}</p>
            </div>
            <div className="border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 py-2 md:hidden">
              <p className="font-label truncate text-[0.6rem] uppercase tracking-[0.12em] text-[var(--secondary-container)]">{t("connectedAs", { name: displayName })}</p>
              <p className="font-label mt-1 truncate text-[0.55rem] uppercase tracking-[0.16em] text-[var(--outline)]">{t("authenticated")}</p>
            </div>
          </div>
        </section>
        <DashboardControlPanel displayName={displayName} />
      </div>
    </main>
  );
}
