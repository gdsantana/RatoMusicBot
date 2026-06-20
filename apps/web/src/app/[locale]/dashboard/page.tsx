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
    <main className="relative min-h-screen overflow-hidden bg-[var(--background)] text-[var(--on-surface)]">
      <div className="crt-noise" />
      <div className="crt-scanlines" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_16%_12%,rgba(188,19,254,0.24),transparent_30rem),radial-gradient(circle_at_86%_18%,rgba(0,251,251,0.13),transparent_28rem),linear-gradient(180deg,transparent,rgba(14,14,14,0.76)_72%)]" />

      <header className="relative z-50 border-b-2 border-[var(--primary-container)] bg-[rgba(19,19,19,0.94)] shadow-[0_0_16px_rgba(188,19,254,0.45)]">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between md:px-10">
          <Link className="group flex min-w-0 items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-container)]" href="/">
            <span className="relative h-11 w-11 shrink-0 overflow-hidden border border-[var(--secondary-container)] bg-black shadow-[0_0_16px_rgba(0,251,251,0.45)]">
              <Image alt="RatoMusicBot" className="object-cover object-[50%_58%] transition-transform duration-200 group-hover:scale-105" fill priority sizes="44px" src={ratLogo} />
            </span>
            <span className="min-w-0">
              <span className="font-display terminal-glow-text block truncate text-base font-extrabold uppercase tracking-[-0.04em] text-[var(--primary)] md:text-xl">RatoMusicBot</span>
              <span className="font-label block truncate text-[0.62rem] uppercase tracking-[0.24em] text-[var(--secondary-container)]">{t("brandTagline")}</span>
            </span>
          </Link>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
            <div className="border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 py-2">
              <p className="font-label text-[0.62rem] uppercase tracking-[0.18em] text-[var(--outline)]">{t("authenticated")}</p>
              <p className="font-label mt-1 truncate text-xs uppercase tracking-[0.14em] text-[var(--secondary-container)]">{t("connectedAs", { name: displayName })}</p>
            </div>
            <form action={`/auth/logout?locale=${locale}`} method="post">
              <button className="arcade-button min-h-11 w-full px-5 py-2.5 text-xs sm:w-auto" type="submit">
                {t("logout")}
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-6 md:px-10 md:py-8">
        <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="crt-panel corner-brackets p-5">
            <p className="font-label cyan-glow-text text-xs uppercase tracking-[0.2em] text-[var(--secondary-container)]">{t("eyebrow")}</p>
            <h1 className="font-display terminal-glow-text mt-3 text-3xl font-extrabold uppercase tracking-[-0.05em] text-[var(--secondary)] sm:text-4xl">{t("title")}</h1>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-[var(--on-surface-muted)]">{t("intro")}</p>
          </div>

          <BotStatusCard />
        </section>

        <DashboardControlPanel displayName={displayName} />
      </div>
    </main>
  );
}
