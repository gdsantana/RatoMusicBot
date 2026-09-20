import { useTranslations } from "next-intl";
import Image from "next/image";
import type { LucideIcon } from "lucide-react";
import { ActivityIcon, CheckIcon, Disc3Icon, ListMusicIcon, LockIcon, NetworkIcon, PauseIcon, PlayIcon, RadioIcon, SearchIcon, SkipBackIcon, SkipForwardIcon, SlidersHorizontalIcon, TerminalIcon } from "lucide-react";
import { BotStatusCard } from "@/components/bot-status-card";
import { LanguageSelector } from "@/components/language-selector";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Link } from "@/i18n/navigation";
import ratLogo from "../../../rato branco enhanced.png";

type Feature = { icon: LucideIcon; title: string; copy: string; tone: "cyan" | "purple"; preview?: "queue" | "controls" };

const queueRows = [
  { index: "01", status: "PLAYING", title: "HOME - Resonance", time: "03:32", user: "gdsantana" },
  { index: "02", status: "NEXT", title: "Kavinsky - Nightcall", time: "04:17", user: "user42" },
  { index: "03", status: "BUFFER", title: "Perturbator - Future Club", time: "05:02", user: "rato" },
];

const commandRows = ["/play url:https://youtube.com/...", "/queue show", "/skip", "/loop mode:track"];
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
    { href: "/dashboard", label: nav("dashboard") },
  ];
  const features: Feature[] = [
    { copy: t("features.serverQueue.copy"), icon: ListMusicIcon, preview: "queue", title: t("features.serverQueue.title"), tone: "purple" },
    { copy: t("features.sessionControl.copy"), icon: SlidersHorizontalIcon, preview: "controls", title: t("features.sessionControl.title"), tone: "cyan" },
    { copy: t("features.youtube.copy"), icon: SearchIcon, title: t("features.youtube.title"), tone: "purple" },
    { copy: t("features.dashboard.copy"), icon: TerminalIcon, title: t("features.dashboard.title"), tone: "cyan" },
    { copy: t("features.status.copy"), icon: ActivityIcon, title: t("features.status.title"), tone: "purple" },
    { copy: t("features.discord.copy"), icon: NetworkIcon, title: t("features.discord.title"), tone: "cyan" },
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
          <div className="flex items-center gap-2"><LanguageSelector /><Button asChild className="lg:hidden" size="sm"><Link href="/dashboard">{nav("dashboard")}</Link></Button><Button asChild className="hidden lg:inline-flex"><Link href="/login?next=/dashboard">{nav("discordOauth")}</Link></Button></div>
        </div>
        <nav aria-label={nav("aria")} className="mx-auto flex max-w-7xl snap-x gap-2 overflow-x-auto border-t px-4 py-2 [mask-image:linear-gradient(to_right,transparent,black_1rem,black_calc(100%-1rem),transparent)] [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
          {navItems.map((item) => <Button asChild className="snap-start" key={item.href} size="sm" variant="outline"><Link href={item.href}>{item.label}</Link></Button>)}
        </nav>
      </header>

      <section className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-7xl items-center gap-10 px-4 py-16 md:px-10 lg:grid-cols-2">
        <div>
          <Badge variant="secondary">{t("heroKicker")}</Badge>
          <h1 className="terminal-glow-text mt-6 max-w-2xl text-balance text-4xl font-semibold text-primary sm:text-5xl lg:text-6xl">{t("heroTitle")}<span className="cursor-blink">_</span></h1>
          <p className="mt-6 max-w-2xl text-pretty text-base leading-8 text-muted-foreground md:text-lg">{t("heroCopy")}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row"><Button asChild size="lg"><Link href="/dashboard">{t("dashboardCta")}</Link></Button><Button asChild size="lg" variant="secondary"><Link href="/login?next=/dashboard">{t("inviteCta")}</Link></Button></div>
          <Alert className="mt-6 max-w-2xl"><LockIcon /><AlertTitle id="access-notice-title">{t("accessNotice.title")}</AlertTitle><AlertDescription><p>{t("accessNotice.copy")}</p><p className="mt-2 text-secondary">{t("accessNotice.contact")}</p><div className="mt-3 flex gap-2">{creatorLinks.map((link) => <Button asChild key={link.label} size="sm" variant="outline"><a aria-label={t("accessNotice.creatorLinkAria", { name: link.label })} href={link.href} rel="noopener noreferrer" target="_blank">{link.label} ↗</a></Button>)}</div></AlertDescription></Alert>
          <div className="mt-8 grid max-w-2xl gap-3 sm:grid-cols-3"><Metric label="SYSTEM" value="ONLINE" /><Metric label="COMMANDS" value="06" /><Metric label="QUEUE_MODE" value="GUILD" /></div>
        </div>

        <Card className="mx-auto w-full max-w-md">
          <CardHeader><CardDescription className="text-secondary">{t("nowPlaying")}</CardDescription></CardHeader>
          <CardContent>
            <div className="flex items-center gap-4"><div className="relative size-20 shrink-0 overflow-hidden rounded-lg border bg-black"><Image alt={t("mascotAlt")} className="-outline-offset-1 object-cover object-[50%_58%] outline outline-1 outline-white/10" fill sizes="80px" src={ratLogo} /></div><div className="min-w-0"><h2 className="truncate text-xl font-medium">Cyberpunk Synthwave Mix 2077</h2><p className="mt-2 font-mono text-xs text-muted-foreground">DJ_NEON_RAT // 01:04:22</p></div></div>
            <Progress className="mt-7" value={33} />
            <div className="mt-2 flex justify-between font-mono text-xs text-muted-foreground"><span>21:14</span><span>01:04:22</span></div>
            <div className="mt-6 flex justify-center gap-3"><Button aria-label="Previous" size="icon" variant="outline"><SkipBackIcon /></Button><Button aria-label="Pause" size="icon"><PauseIcon /></Button><Button aria-label="Next" size="icon" variant="outline"><SkipForwardIcon /></Button></div>
          </CardContent>
          <CardFooter className="justify-center text-xs text-muted-foreground">{t("playerDemoLabel")}</CardFooter>
        </Card>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 md:px-10" id="features">
        <SectionTitle eyebrow={t("featuresEyebrow")} status="02 // MODULES_READY" title={t("featuresTitle")} />
        <div className="grid gap-5 lg:grid-cols-2">
          {features.map(({ icon: Icon, ...feature }, index) => (
            <Card className={`interactive-card relative ${feature.preview ? "min-h-80" : "lg:min-h-52"}`} key={feature.title}>
              <CardHeader className={feature.preview ? "sm:grid-cols-[minmax(0,1fr)_minmax(220px,0.9fr)] sm:gap-8" : undefined}>
                <div>
                  <div className="mb-8 flex items-center justify-between">
                    <div className={`grid size-10 place-items-center rounded-lg ${feature.tone === "cyan" ? "bg-secondary/10 text-secondary" : "bg-primary/10 text-primary"}`}><Icon className="size-5" /></div>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">MODULE_{String(index + 1).padStart(2, "0")}</span>
                  </div>
                  <CardTitle className={feature.preview ? "text-xl" : undefined}>{feature.title}</CardTitle>
                  <CardDescription className="mt-2 max-w-lg leading-6">{feature.copy}</CardDescription>
                </div>
                {feature.preview ? <FeaturePreview type={feature.preview} /> : null}
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-16 md:px-10 lg:grid-cols-[minmax(0,1fr)_360px]" id="player">
        <Card className="overflow-hidden">
          <CardHeader className="md:grid-cols-[1fr_auto]"><div><CardDescription className="text-secondary">{t("audioConsole")}</CardDescription><CardTitle className="mt-2 text-3xl md:text-4xl">{t("playerTitle")}</CardTitle></div><BotStatusCard variant="inline" /></CardHeader>
          <CardContent>
            <div className="neon-purple-border grid gap-5 rounded-xl bg-background/70 p-4 sm:p-5 xl:grid-cols-[minmax(0,1fr)_220px]">
              <div className="flex min-w-0 items-center gap-4">
                <div className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-black sm:size-24"><Image alt={t("mascotAlt")} className="-outline-offset-1 object-cover object-[50%_58%] outline outline-1 outline-white/10" fill sizes="96px" src={ratLogo} /></div>
                <div className="min-w-0 flex-1"><div className="flex items-center gap-2 font-mono text-xs text-primary"><Disc3Icon className="equalizer-bar-active size-4" /> {t("nowPlaying")}</div><h3 className="mt-2 truncate text-lg font-semibold sm:text-xl">HOME - Resonance</h3><p className="mt-1 text-xs text-muted-foreground">HOME // Odyssey</p><Progress className="mt-4" value={38} /><div className="mt-2 flex justify-between font-mono text-xs tabular-nums text-muted-foreground"><span>01:20</span><span>03:32</span></div></div>
              </div>
              <div className="flex items-center justify-center gap-3 xl:border-l xl:pl-5"><Button aria-label={t("playerPrevious")} size="icon" variant="outline"><SkipBackIcon /></Button><Button aria-label={t("playerPause")} className="size-12" size="icon"><PauseIcon /></Button><Button aria-label={t("playerNext")} size="icon" variant="outline"><SkipForwardIcon /></Button></div>
            </div>

            <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_240px]">
              <div className="rounded-xl bg-muted/20 p-2 ring-1 ring-foreground/10"><div className="flex items-center justify-between px-2 py-2"><span className="text-sm font-medium">{t("queueBuffer")}</span><Badge variant="secondary">SYNCED</Badge></div><div className="space-y-2">{queueRows.map((row, index) => <div className={`grid gap-2 rounded-lg p-3 text-sm ring-1 ${index === 0 ? "bg-primary/10 ring-primary/40" : "bg-background/50 ring-foreground/10"} md:grid-cols-[32px_80px_minmax(0,1fr)_56px]`} key={row.index}><span className="font-mono tabular-nums text-muted-foreground">{row.index}</span><Badge variant={index === 0 ? "secondary" : "outline"}>{row.status}</Badge><span className="truncate font-medium">{row.title}</span><span className="font-mono tabular-nums text-muted-foreground">{row.time}</span><span className="text-xs text-muted-foreground md:col-start-3">{t("requestedBy")}: {row.user}</span></div>)}</div></div>
              <div className="rounded-xl bg-muted/20 p-4 ring-1 ring-foreground/10"><div className="flex items-center justify-between"><p className="text-sm font-medium">{t("signal")}</p><RadioIcon className="size-4 text-secondary" /></div><div className="mt-5 flex h-28 items-end justify-between gap-1.5 rounded-lg bg-background/50 p-3">{[44,72,36,88,58,96,48,76,64,86,42,70].map((height,index) => <span className="equalizer-bar equalizer-bar-active w-full rounded-t-sm bg-secondary" key={`${height}-${index}`} style={{ animationDelay: `${index * -70}ms`, height: `${height}%` }} />)}</div><div className="mt-4 grid grid-cols-2 gap-2"><SignalStat label="VOL" value="72%" /><SignalStat label="MODE" value="LOOP_OFF" /><SignalStat label="GUILD" value="DEMO" /><SignalStat label="SRC" value="YOUTUBE" /></div></div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-background/80" id="commands"><CardHeader><div className="flex items-center justify-between"><CardTitle>{t("commandLine")}</CardTitle><span className="flex items-center gap-2 font-mono text-[10px] text-success"><span className="size-1.5 rounded-full bg-success shadow-[0_0_8px_var(--success)]" />LIVE</span></div></CardHeader><CardContent><div className="space-y-4 font-mono text-xs">{commandRows.map((command, index) => <div className="border-b border-border/70 pb-4" key={command}><p className="break-all text-foreground"><span className="text-secondary">rato@discord:~$</span> {command}</p><p className="mt-2 flex items-center gap-2 text-muted-foreground"><CheckIcon className="size-3.5 text-success" />{index === 0 ? "track_resolved // queued" : index === 1 ? "buffer_ready // 03 tracks" : index === 2 ? "playback_advanced" : "loop_mode // track"}</p></div>)}<p className="text-foreground"><span className="text-secondary">rato@discord:~$</span> <span className="cursor-blink">_</span></p></div><Button asChild className="mt-6 w-full" variant="secondary"><Link href="/login?next=/dashboard">{t("connectBot")}</Link></Button></CardContent></Card>
      </section>

      <footer className="border-t bg-card px-4 py-8 md:px-10"><div className="mx-auto flex max-w-7xl flex-col gap-4 md:flex-row md:items-center md:justify-between"><p className="font-mono text-xs">{t("footerStatus")}</p><div className="flex gap-3">{creatorLinks.map((link) => <Button asChild key={link.label} size="sm" variant="link"><a aria-label={t("accessNotice.creatorLinkAria", { name: link.label })} href={link.href} rel="noopener noreferrer" target="_blank">{link.label} ↗</a></Button>)}</div></div></footer>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) { return <Card size="sm"><CardHeader><CardDescription className="font-mono text-xs">{label}</CardDescription><CardTitle className="text-xl tabular-nums">{value}</CardTitle></CardHeader></Card>; }
function SectionTitle({ eyebrow, status, title }: { eyebrow: string; status?: string; title: string }) { return <div className="mb-8"><div className="flex items-center justify-between gap-4"><p className="font-mono text-xs text-secondary">{eyebrow}</p>{status ? <p className="hidden font-mono text-[10px] text-muted-foreground sm:block">{status}</p> : null}</div><h2 className="mt-2 max-w-3xl text-balance text-2xl font-semibold md:text-3xl">{title}</h2><Separator className="mt-4" /></div>; }
function SignalStat({ label, value }: { label: string; value: string }) { return <div className="rounded-lg bg-background/50 p-2.5 ring-1 ring-foreground/10"><p className="font-mono text-[10px] text-muted-foreground">{label}</p><p className="mt-1 truncate font-mono text-xs tabular-nums text-secondary">{value}</p></div>; }

function FeaturePreview({ type }: { type: "queue" | "controls" }) {
  if (type === "controls") return <div className="mt-6 flex min-h-40 flex-col justify-between rounded-xl bg-background/60 p-4 ring-1 ring-secondary/30 sm:mt-0"><div className="flex items-center justify-between font-mono text-[10px] text-secondary"><span>SESSION_CONTROL</span><span>ACTIVE</span></div><div className="flex justify-center gap-3"><span className="grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground ring-1 ring-foreground/10"><SkipBackIcon className="size-4" /></span><span className="grid size-12 place-items-center rounded-lg bg-secondary text-secondary-foreground shadow-[0_0_18px_rgba(0,251,251,0.28)]"><PlayIcon className="ml-0.5 size-5" /></span><span className="grid size-10 place-items-center rounded-lg bg-muted text-muted-foreground ring-1 ring-foreground/10"><SkipForwardIcon className="size-4" /></span></div><div className="grid grid-cols-3 gap-2 font-mono text-[9px] text-muted-foreground"><span>VOL_72</span><span className="text-center">LOOP_OFF</span><span className="text-right">LIVE</span></div></div>;
  return <div className="mt-6 space-y-2 rounded-xl bg-background/60 p-3 ring-1 ring-primary/30 sm:mt-0">{queueRows.map((row, index) => <div className={`grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-3 py-2.5 text-xs ${index === 0 ? "bg-primary/10 text-primary" : "bg-muted/50 text-muted-foreground"}`} key={row.index}><span className="font-mono tabular-nums">{row.index}</span><span className="truncate">{row.title}</span><span className="font-mono tabular-nums">{row.time}</span></div>)}</div>;
}
