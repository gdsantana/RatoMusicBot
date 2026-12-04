import { getTranslations, setRequestLocale } from "next-intl/server";
import Image from "next/image";
import { redirect } from "next/navigation";
import { BotStatusCard } from "@/components/bot-status-card";
import { DashboardControlPanel } from "@/components/dashboard-control-panel";
import { canViewOperationalLogs, hasPlatformAccess } from "@/lib/auth/permissions";
import { Link } from "@/i18n/navigation";
import { type Locale, isLocale, localizePath } from "@/i18n/routing";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import ratLogo from "../../../../rato branco enhanced.png";
import { ListIcon, PowerIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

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

  const showLogs = await canViewOperationalLogs(supabase, user.id);
  const logs = await getTranslations("logs");
  const displayName = getDisplayName(user.user_metadata, user.email, t("fallbackUser"));

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-transparent text-foreground">
      <header className="relative z-50 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex min-h-14 max-w-[1536px] items-center justify-between gap-3 px-3 py-2 md:px-10">
          <Link className="group flex min-w-0 items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring" href="/">
            <span className="relative size-9 shrink-0 overflow-hidden rounded-lg border bg-black md:size-10">
              <Image alt="RatoMusicBot" className="-outline-offset-1 object-cover object-[50%_58%] outline outline-1 outline-white/10 transition-transform duration-200 group-hover:scale-105" fill priority sizes="40px" src={ratLogo} />
            </span>
            <span className="min-w-0">
              <span className="terminal-glow-text font-display block truncate text-sm font-semibold text-primary md:text-lg">RatoMusicBot</span>
              <span className="cyan-glow-text block truncate font-mono text-xs text-secondary">{t("brandTagline")}</span>
            </span>
          </Link>

          <div className="flex min-w-0 shrink-0 items-center justify-end gap-2 md:gap-4">
            {showLogs && (
              <Button asChild size="sm" variant="ghost">
                <Link href="/dashboard/logs" aria-label={logs("title")} title={logs("title")}>
                  <ListIcon aria-hidden="true" />
                  <span className="hidden sm:inline">{logs("title")}</span>
                </Link>
              </Button>
            )}
            <BotStatusCard variant="compact" />
            <div className="hidden min-w-0 max-w-[220px] border-l pl-4 md:block">
              <p className="truncate text-xs text-secondary">{t("connectedAs", { name: displayName })}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">{t("authenticated")}</p>
            </div>
            <form action={`/auth/logout?locale=${locale}`} method="post">
              <Button
                aria-label={t("logoutAria")}
                size="icon"
                title={t("logout")}
                type="submit"
                variant="destructive"
              >
                <span className="sr-only">{t("logout")}</span>
                <PowerIcon aria-hidden="true" />
              </Button>
            </form>
          </div>
        </div>
      </header>

      <div className="relative z-10 mx-auto flex w-full max-w-[1536px] flex-col gap-6 px-4 py-4 md:px-10 md:py-5">
        <DashboardControlPanel displayName={displayName} />
      </div>
    </main>
  );
}
