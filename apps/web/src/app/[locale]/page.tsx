import { useTranslations } from "next-intl";
import Image from "next/image";
import { LockIcon, PauseIcon, PlayIcon, RepeatIcon, SkipBackIcon, SkipForwardIcon } from "lucide-react";
import { BotStatusCard } from "@/components/bot-status-card";
import { InstallCommand } from "@/components/install-command";
import { LanguageSelector } from "@/components/language-selector";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Link } from "@/i18n/navigation";
import ratLogo from "../../../rato branco enhanced.png";

const queueRows = [
  { index: "01", title: "HOME - Resonance", time: "03:32" },
  { index: "02", title: "Kavinsky - Nightcall", time: "04:17" },
  { index: "03", title: "Perturbator - Future Club", time: "05:02" },
];

const playArgument = `link:${queueRows[0].title}`;
const commandRows = [`/play ${playArgument}`, "/queue show", "/skip", "/loop mode:track"];
const creatorLinks = [
  { href: "https://www.linkedin.com/in/gdsantana/", label: "LinkedIn" },
  { href: "https://github.com/gdsantana/", label: "GitHub" },
];

export default function Home() {
  const t = useTranslations("home");
  const nav = useTranslations("nav");
  const navItems = [
    { href: "/#features", label: nav("features") },
    { href: "/#player", label: nav("player") },
    { href: "/#commands", label: nav("commands") },
    { href: "/docs", label: nav("docs") },
  ];

  return (
    <main className="min-h-screen bg-transparent text-foreground">
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 md:px-10">
          <Link className="flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" href="/">
            <span className="relative size-10 shrink-0 overflow-hidden rounded-lg border bg-black"><Image alt="RatoMusicBot" className="-outline-offset-1 object-cover object-[50%_58%] outline outline-1 outline-white/10" fill priority sizes="40px" src={ratLogo} /></span>
            <span className="min-w-0"><span className="terminal-glow-text block truncate font-display text-base font-semibold text-primary md:text-xl">RatoMusicBot</span><span className="cyan-glow-text hidden truncate font-mono text-xs text-secondary sm:block">{t("brandTagline")}</span></span>
          </Link>
          <nav aria-label={nav("aria")} className="hidden items-center gap-1 lg:flex">
            {navItems.map((item) => <Button asChild key={item.href} variant="ghost"><Link href={item.href}>{item.label}</Link></Button>)}
          </nav>
          <div className="flex items-center gap-2"><LanguageSelector /><Button asChild className="hidden lg:inline-flex"><Link href="/dashboard">{t("dashboardCta")}</Link></Button></div>
        </div>
        <nav aria-label={nav("aria")} className="mx-auto flex max-w-7xl flex-wrap gap-2 border-t px-4 py-2 lg:hidden">
          {navItems.map((item) => <Button asChild key={item.href} size="sm" variant="outline"><Link href={item.href}>{item.label}</Link></Button>)}
        </nav>
      </header>

      <section className="mx-auto grid max-w-7xl items-center gap-8 px-4 py-12 md:px-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-14 lg:py-24">
        <div className="min-w-0">
          <h1 className="terminal-glow-text max-w-xl text-balance text-4xl font-semibold text-primary sm:text-5xl xl:text-6xl">{t("heroTitle")}<span aria-hidden="true" className="cursor-blink">_</span></h1>
          <p className="mt-4 max-w-md text-pretty leading-relaxed text-muted-foreground md:text-lg">{t("heroCopy")}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link href="/dashboard">{t("dashboardCta")}</Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/docs">{t("install")}</Link></Button>
          </div>
          <div className="mt-5"><InstallCommand /></div>
          <div className="mt-6 flex items-start gap-2.5 border-l border-primary/40 pl-3 text-sm">
            <LockIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <div>
              <p className="font-medium">{t("accessNotice.title")}</p>
              <p className="mt-1 text-pretty text-muted-foreground">{t("accessNotice.contact")}</p>
              <div className="flex flex-wrap gap-x-4">
                {creatorLinks.map((link) => (
                  <Button asChild className="px-0 underline" key={link.label} size="sm" variant="link">
                    <a aria-label={t("accessNotice.creatorLinkAria", { name: link.label })} href={link.href} rel="noopener noreferrer" target="_blank">{link.label} ↗</a>
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <Card className="w-full max-w-lg min-w-0 scroll-mt-40 lg:justify-self-end" id="player">
          <CardHeader><CardDescription className="text-secondary">{t("playerDemoLabel")}</CardDescription></CardHeader>
          <CardContent>
            <div className="flex items-center gap-4"><div className="relative size-16 shrink-0 overflow-hidden rounded-lg border bg-black sm:size-20"><Image alt={t("mascotAlt")} className="-outline-offset-1 object-cover object-[50%_58%] outline outline-1 outline-white/10" fill sizes="80px" src={ratLogo} /></div><div className="min-w-0"><h2 className="text-pretty text-lg font-medium sm:text-xl">{queueRows[0].title}</h2><p className="mt-2 font-mono text-xs text-muted-foreground">HOME // Odyssey</p></div></div>
            <Progress aria-label={t("playerDemoLabel")} className="mt-6" value={38} />
            <div className="mt-2 flex justify-between font-mono text-xs text-muted-foreground"><span>01:20</span><span>{queueRows[0].time}</span></div>
            <div aria-hidden="true" className="mt-5 flex justify-center gap-3">
              <Button asChild size="icon" static variant="outline"><span><SkipBackIcon /></span></Button>
              <Button asChild size="icon" static><span><PauseIcon /></span></Button>
              <Button asChild size="icon" static variant="outline"><span><SkipForwardIcon /></span></Button>
            </div>
          </CardContent>
          <CardFooter className="justify-center text-xs text-muted-foreground">{t("demoNotice")}</CardFooter>
        </Card>
      </section>

      <section className="mx-auto max-w-7xl scroll-mt-32 px-4 pt-6 pb-12 md:px-10 lg:scroll-mt-24 lg:pb-16" id="features">
        <h2 className="mb-6 text-2xl font-semibold md:text-3xl">{t("featuresTitle")}</h2>
        <div className="grid gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <article className="flex flex-col justify-between gap-6 rounded-2xl border border-primary/25 bg-linear-to-br from-primary/10 to-card p-5 sm:p-7 md:row-span-2">
            <div>
              <h3 className="text-2xl font-medium text-primary md:text-3xl">{t("features.serverQueue.title")}</h3>
              <p className="mt-2 max-w-md text-pretty text-sm leading-relaxed text-muted-foreground">{t("features.serverQueue.copy")}</p>
            </div>
            <ol className="overflow-hidden rounded-xl border border-primary/20 bg-background/80">
              {queueRows.map((row, index) => (
                <li className={`grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 font-mono text-xs tabular-nums not-first:border-t not-first:border-primary/15 sm:gap-5 sm:px-5 sm:py-4 sm:text-sm ${index === 0 ? "bg-primary/10 text-primary" : "text-muted-foreground"}`} key={row.index}>
                  {index === 0 ? <PlayIcon aria-label={t("nowPlaying")} className="size-4 fill-current" role="img" /> : <span aria-hidden="true" className="text-center">{row.index}</span>}
                  <span>{row.title}</span>
                  <span>{row.time}</span>
                </li>
              ))}
            </ol>
          </article>
          <article className="rounded-2xl border border-secondary/20 bg-card p-5 sm:p-6">
            <h3 className="text-xl font-medium">{t("features.sessionControl.title")}</h3>
            <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">{t("features.sessionControl.copy")}</p>
            <div aria-hidden="true" className="mt-5 grid grid-cols-4 divide-x overflow-hidden rounded-lg border border-secondary/20 bg-background/70 text-secondary">
              <span className="grid place-items-center py-3"><SkipBackIcon className="size-4" /></span>
              <span className="grid place-items-center bg-secondary/15"><PauseIcon className="size-4" /></span>
              <span className="grid place-items-center"><SkipForwardIcon className="size-4" /></span>
              <span className="grid place-items-center"><RepeatIcon className="size-4" /></span>
            </div>
          </article>
          <article className="rounded-2xl border bg-background/70 p-5 sm:p-6">
            <h3 className="text-lg font-medium">{t("features.youtube.title")}</h3>
            <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">{t("features.youtube.copy")}</p>
            <code className="mt-4 block rounded-md bg-muted/45 px-3 py-2 text-xs leading-relaxed text-muted-foreground"><span className="text-secondary">/play</span> {playArgument}</code>
          </article>
          <div className="grid divide-y rounded-2xl border bg-card md:col-span-2 md:grid-cols-3 md:divide-x md:divide-y-0">
            {(["dashboard", "status", "discord"] as const).map((feature) => (
              <article className="p-5 sm:p-6" key={feature}>
                <h3 className="font-medium">{t(`features.${feature}.title`)}</h3>
                <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">{t(`features.${feature}.copy`)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-12 md:px-10 lg:grid-cols-2" id="commands">
        <Card>
          <CardHeader><CardTitle>{t("commandLine")}</CardTitle><CardDescription>{t("commandExamples")}</CardDescription></CardHeader>
          <CardContent className="space-y-3 font-mono text-sm">
            {commandRows.map((command) => <p className="break-all" key={command}><span className="text-secondary">&gt; </span>{command}</p>)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("features.status.title")}</CardTitle><CardDescription>{t("features.status.copy")}</CardDescription></CardHeader>
          <CardContent><BotStatusCard variant="inline" /></CardContent>
        </Card>
      </section>

      <footer className="border-t bg-card px-4 py-8 md:px-10"><div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row md:items-center md:justify-between"><p className="font-mono text-xs">{t("footerStatus")}</p><div className="flex gap-3">{creatorLinks.map((link) => <Button asChild key={link.label} size="sm" variant="link"><a aria-label={t("accessNotice.creatorLinkAria", { name: link.label })} href={link.href} rel="noopener noreferrer" target="_blank">{link.label} ↗</a></Button>)}</div></div></footer>
    </main>
  );
}
