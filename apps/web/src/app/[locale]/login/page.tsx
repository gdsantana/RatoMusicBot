import { getTranslations, setRequestLocale } from "next-intl/server";
import Image from "next/image";
import { MessageCircleIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { type Locale, isLocale } from "@/i18n/routing";
import { getSafeNextPath } from "@/lib/site-url";
import ratLogo from "../../../../rato branco enhanced.png";

type LoginPageProps = {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{ error?: string; next?: string }>;
};

export default async function LoginPage({ params, searchParams }: LoginPageProps) {
  const { locale: rawLocale } = await params;
  const locale = (isLocale(rawLocale) ? rawLocale : "en") satisfies Locale;
  setRequestLocale(locale);
  const t = await getTranslations("login");
  const resolvedSearchParams = await searchParams;
  const next = getSafeNextPath(resolvedSearchParams?.next);

  return (
    <main className="flex min-h-screen items-center justify-center bg-transparent px-4 py-10 md:px-10">
      <Card className="neon-purple-border w-full max-w-lg">
        <CardHeader className="items-center text-center">
          <div className="relative mb-4 size-28 overflow-hidden rounded-xl border bg-black">
            <Image alt={t("mascotAlt")} className="-outline-offset-1 object-cover object-[50%_58%] outline outline-1 outline-white/10" fill priority sizes="112px" src={ratLogo} />
          </div>
          <CardDescription className="font-mono text-secondary">{t("authRequired")}</CardDescription>
          <CardTitle className="terminal-glow-text text-3xl sm:text-4xl">{t("title")}<span className="cursor-blink text-primary">_</span></CardTitle>
          <CardDescription className="max-w-sm text-pretty">{t("copy")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          {resolvedSearchParams?.error ? (
            <Alert variant="destructive">
              <AlertTitle>{t("authError")}</AlertTitle>
              <AlertDescription className="break-words">{resolvedSearchParams.error}</AlertDescription>
            </Alert>
          ) : null}
          <form action="/auth/login" method="post">
            <input name="locale" type="hidden" value={locale} />
            <input name="next" type="hidden" value={next} />
            <Button className="w-full" size="lg" type="submit">
              <MessageCircleIcon data-icon="inline-start" />
              {t("continueWithDiscord")}
            </Button>
          </form>
          <div className="rounded-lg border bg-muted/30 p-4">
            <span className="block text-sm font-medium">{t("permissionScopes")}</span>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge variant="secondary">identify</Badge>
              <Badge variant="secondary">guilds</Badge>
            </div>
          </div>
          <div className="space-y-1 font-mono text-xs text-muted-foreground">
            <p>{t("oauthReady")}</p>
            <p>{t("providerLocked")}</p>
            <p>{t("redirectTarget")} <span className="text-primary">{next}</span></p>
          </div>
        </CardContent>
        <CardFooter className="flex-wrap justify-between gap-2 font-mono text-xs text-muted-foreground">
          <span>auth.flow=<span className="text-primary">auth_code</span></span>
          <span>provider=<span className="text-secondary">discord</span></span>
          <span>state=<span className="text-success">protected</span></span>
        </CardFooter>
      </Card>
    </main>
  );
}
