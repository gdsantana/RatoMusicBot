import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { BotStatusCard } from "@/components/bot-status-card";
import { type Locale, isLocale, localizePath } from "@/i18n/routing";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  const displayName = getDisplayName(user.user_metadata, user.email, t("fallbackUser"));

  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-6 sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_16%_12%,rgba(255,169,254,0.16),transparent_28rem),radial-gradient(circle_at_86%_22%,rgba(113,6,243,0.2),transparent_30rem)]" />
      <div className="relative mx-auto flex w-full max-w-6xl flex-col gap-6">
        <header className="flex flex-col gap-4 rounded-[1.75rem] border border-[color:var(--stone-line)] bg-[var(--surface-glass)] p-5 shadow-[0_18px_70px_rgba(0,0,0,0.34)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-label text-xs uppercase tracking-[0.24em] text-[var(--primary-bright)]">{t("authenticated")}</p>
            <h1 className="font-display mt-2 text-3xl font-extrabold tracking-[-0.04em] text-[var(--on-surface)] sm:text-4xl">{t("title")}</h1>
            <p className="mt-2 text-sm text-[var(--on-surface-muted)]">{t("connectedAs", { name: displayName })}</p>
          </div>

          <form action={`/auth/logout?locale=${locale}`} method="post">
            <button className="inline-flex min-h-11 items-center justify-center rounded-full border border-[color:var(--outline-variant)] bg-[var(--surface-container-lowest)] px-5 py-2.5 text-sm font-bold text-[var(--on-surface)] outline-none transition-[background-color,border-color,scale] duration-200 hover:border-[color:var(--primary-glow)] hover:bg-[var(--primary-soft)] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" type="submit">
              {t("logout")}
            </button>
          </form>
        </header>

        <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="rounded-[2rem] border border-[color:var(--stone-line)] bg-[linear-gradient(145deg,var(--surface-container),var(--surface-container-low))] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.38)]">
            <p className="font-label text-xs uppercase tracking-[0.24em] text-[var(--secondary-bright)]">{t("nextStep")}</p>
            <h2 className="font-display mt-4 text-3xl font-extrabold tracking-[-0.04em] text-[var(--on-surface)]">{t("protectedTitle")}</h2>
            <p className="mt-4 max-w-2xl leading-7 text-[var(--on-surface-muted)]">{t("protectedCopy")}</p>
          </div>

          <BotStatusCard />
        </section>
      </div>
    </main>
  );
}
