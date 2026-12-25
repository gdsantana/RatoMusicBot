import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { DashboardControlPanel } from "@/components/dashboard-control-panel";
import { canViewOperationalLogs, requirePlatformAccess } from "@/lib/auth/permissions";
import { getBotGuilds } from "@/lib/bot-api";
import { listPlaylists } from "@/lib/playlists/queries";
import { PLAYLIST_PAGE_SIZE } from "@/lib/playlists/validation";
import { type Locale, isLocale, localizePath } from "@/i18n/routing";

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
  const auth = await requirePlatformAccess();

  if (!auth.ok) {
    redirect(localizePath(auth.response.status === 401 ? "/login?next=/dashboard" : "/access-denied", locale));
  }

  const { memberships, user } = auth.context;
  // Sent with the page so the browser does not need more requests before the first render.
  // Failures become null and the dashboard requests the data again.
  const showLogs = canViewOperationalLogs(auth.context);
  const [botGuilds, initialPlaylists] = await Promise.all([
    getBotGuilds(memberships).catch(() => null),
    listPlaylists(auth.context, { limit: PLAYLIST_PAGE_SIZE, offset: 0, search: null }).catch(() => null),
  ]);
  const displayName = getDisplayName(user.user_metadata, user.email, t("fallbackUser"));
  const avatarUrl = typeof user.user_metadata.avatar_url === "string" && /^https:\/\//i.test(user.user_metadata.avatar_url) ? user.user_metadata.avatar_url : null;

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-transparent text-foreground">
      <DashboardControlPanel avatarUrl={avatarUrl} displayName={displayName} hasOtherGuilds={botGuilds?.hasOthers ?? false} initialGuilds={botGuilds?.guilds ?? null} initialPlaylists={initialPlaylists} locale={locale} showLogs={showLogs} />
    </main>
  );
}
