import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { DashboardControlPanel } from "@/components/dashboard-control-panel";
import { canViewOperationalLogs, hasPlatformAccess } from "@/lib/auth/permissions";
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

  if (!(await hasPlatformAccess(supabase, user.id))) {
    redirect(localizePath("/access-denied", locale));
  }

  const showLogs = await canViewOperationalLogs(supabase, user.id);
  const displayName = getDisplayName(user.user_metadata, user.email, t("fallbackUser"));
  const avatarUrl = typeof user.user_metadata.avatar_url === "string" && /^https:\/\//i.test(user.user_metadata.avatar_url) ? user.user_metadata.avatar_url : null;

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-transparent text-foreground">
      <DashboardControlPanel avatarUrl={avatarUrl} displayName={displayName} locale={locale} showLogs={showLogs} />
    </main>
  );
}
