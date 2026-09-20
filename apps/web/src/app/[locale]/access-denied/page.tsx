import { getTranslations, setRequestLocale } from "next-intl/server";
import Link from "next/link";
import { ShieldAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { type Locale, isLocale, localizePath } from "@/i18n/routing";

type AccessDeniedPageProps = { params: Promise<{ locale: string }> };

export default async function AccessDeniedPage({ params }: AccessDeniedPageProps) {
  const { locale: rawLocale } = await params;
  const locale = (isLocale(rawLocale) ? rawLocale : "en") satisfies Locale;
  setRequestLocale(locale);
  const t = await getTranslations("accessDenied");

  return (
    <main className="flex min-h-screen items-center justify-center bg-transparent px-4 py-10 md:px-10">
      <Card className="neon-purple-border w-full max-w-xl text-center">
        <CardHeader className="items-center">
          <div className="grid size-12 place-items-center rounded-lg bg-destructive/10 text-destructive-foreground"><ShieldAlertIcon /></div>
          <CardDescription className="font-mono text-destructive-foreground">{t("eyebrow")} · 403</CardDescription>
          <CardTitle className="terminal-glow-text text-3xl sm:text-4xl">{t("title")}<span className="cursor-blink text-primary">_</span></CardTitle>
          <CardDescription className="max-w-md text-pretty">{t("copy")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Button asChild variant="secondary"><Link href={localizePath("/", locale)}>{t("home")}</Link></Button>
          <form action={`/auth/logout?locale=${locale}`} method="post"><Button className="w-full" type="submit">{t("logout")}</Button></form>
        </CardContent>
        <CardFooter className="justify-center font-mono text-xs text-muted-foreground">{t("footer")}</CardFooter>
      </Card>
    </main>
  );
}
