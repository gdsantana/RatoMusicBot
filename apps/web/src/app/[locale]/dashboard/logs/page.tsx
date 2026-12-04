import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { OperationalLogFeed } from "@/components/operational-log-feed";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { isLocale, localizePath } from "@/i18n/routing";
import { canViewOperationalLogs } from "@/lib/auth/permissions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function LogsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : "en";
  setRequestLocale(locale);

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(localizePath("/login?next=/dashboard/logs", locale));
  if (!(await canViewOperationalLogs(supabase, user.id))) redirect(localizePath("/access-denied", locale));

  const t = await getTranslations("logs");
  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 text-foreground md:px-10">
      <Button asChild variant="ghost" size="sm" className="mb-6">
        <Link href="/dashboard">{t("back")}</Link>
      </Button>
      <h1 className="font-display text-3xl font-semibold text-primary">{t("title")}</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">{t("description")}</p>
      <OperationalLogFeed />
    </main>
  );
}
