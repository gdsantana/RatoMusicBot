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
    <main className="relative flex h-dvh flex-col overflow-hidden bg-transparent text-foreground">
      <header className="relative z-50 shrink-0 border-b bg-card/95 backdrop-blur">
        <div className="flex min-h-14 items-center justify-between gap-3 px-3 py-2 md:px-4">
          <Link className="group flex min-w-9 items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring" href="/">
            <span className="relative size-9 shrink-0 overflow-hidden rounded-lg border bg-black md:size-10">
              <Image alt="RatoMusicBot" className="-outline-offset-1 object-cover object-[50%_58%] outline outline-1 outline-white/10 transition-transform duration-200 group-hover:scale-105" fill priority sizes="40px" src={ratLogo} />
            </span>
            <span className="hidden min-w-0 sm:block">
              <span className="terminal-glow-text font-display block truncate text-sm font-semibold text-primary md:text-lg">RatoMusicBot</span>
              <span className="cyan-glow-text block truncate font-mono text-xs text-secondary">{t("brandTagline")}</span>
            </span>
          </Link>

          <div className="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2 md:gap-4 [&_[role=status]]:shrink-0">
            {showLogs && (
              <Button asChild size="sm" variant="ghost">
                <Link href="/dashboard/logs" aria-label={logs("title")} title={logs("title")}>
                  <ListIcon aria-hidden="true" />
                  <span className="hidden lg:inline">{logs("title")}</span>
                </Link>
              </Button>
            )}
            <BotStatusCard variant="compact" />
            <div className="min-w-0 max-w-[28vw] border-l pl-2 sm:max-w-[180px] md:max-w-[220px] md:pl-4">
              <p className="truncate text-xs text-secondary" title={displayName}>
                <span className="sm:hidden">{displayName}</span>
                <span className="hidden sm:inline">{t("connectedAs", { name: displayName })}</span>
              </p>
              <p className="mt-1 hidden truncate text-xs text-muted-foreground md:block">{t("authenticated")}</p>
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

      <div className="relative z-10 min-h-0 flex-1">
        <DashboardControlPanel displayName={displayName} />
      </div>
    </main>
  );
}
