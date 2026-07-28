import { useTranslations } from "next-intl";
import Image from "next/image";
import { BotStatusCard } from "@/components/bot-status-card";
import { LanguageSelector } from "@/components/language-selector";
import { Link } from "@/i18n/navigation";
import ratLogo from "../../../rato branco enhanced.png";

type Feature = {
  icon: string;
  title: string;
  copy: string;
  tone: "cyan" | "purple";
};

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
    {
      copy: t("features.serverQueue.copy"),
      icon: "queue_music",
      title: t("features.serverQueue.title"),
      tone: "purple",
    },
    {
      copy: t("features.sessionControl.copy"),
      icon: "tune",
      title: t("features.sessionControl.title"),
      tone: "cyan",
    },
    {
      copy: t("features.youtube.copy"),
      icon: "search",
      title: t("features.youtube.title"),
      tone: "purple",
    },
    {
      copy: t("features.dashboard.copy"),
      icon: "terminal",
      title: t("features.dashboard.title"),
      tone: "cyan",
    },
    {
      copy: t("features.status.copy"),
      icon: "monitor_heart",
      title: t("features.status.title"),
      tone: "purple",
    },
    {
      copy: t("features.discord.copy"),
      icon: "hub",
      title: t("features.discord.title"),
      tone: "cyan",
    },
  ];

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-[var(--background)] text-[var(--on-surface)]">
      <div className="crt-noise" />
      <div className="crt-scanlines" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_12%,rgba(188,19,254,0.22),transparent_32rem),radial-gradient(circle_at_82%_16%,rgba(0,251,251,0.12),transparent_30rem),linear-gradient(180deg,transparent,rgba(14,14,14,0.72)_70%)]" />
      <div className="pointer-events-none absolute left-1/2 top-20 h-80 w-80 -translate-x-1/2 bg-[var(--primary-container)] opacity-10 blur-3xl" />

      <header className="relative z-50 border-b-2 border-[var(--primary-container)] bg-[rgba(19,19,19,0.92)] shadow-[0_0_16px_rgba(188,19,254,0.45)]">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-2 px-3 py-3 min-[450px]:gap-4 min-[450px]:px-4 md:px-10">
          <Link className="group flex min-w-0 items-center gap-2 outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-container)] min-[450px]:gap-3" href="/">
            <span className="relative h-10 w-10 shrink-0 overflow-hidden border border-[var(--secondary-container)] bg-black shadow-[0_0_16px_rgba(0,251,251,0.45)] min-[450px]:h-11 min-[450px]:w-11">
              <Image alt="RatoMusicBot" className="object-cover object-[50%_58%] transition-transform duration-200 group-hover:scale-105" fill priority sizes="44px" src={ratLogo} />
            </span>
            <span className="min-w-0">
              <span className="font-display terminal-glow-text block max-w-24 truncate text-sm font-extrabold uppercase tracking-[-0.04em] text-[var(--primary)] min-[450px]:max-w-none min-[450px]:text-base md:text-xl">RatoMusicBot</span>
              <span className="font-label hidden truncate text-[0.62rem] uppercase tracking-[0.18em] text-[var(--secondary-container)] min-[450px]:block min-[450px]:tracking-[0.24em]">{t("brandTagline")}</span>
            </span>
          </Link>

          <nav aria-label={nav("aria")} className="hidden items-center gap-2 lg:flex">
            {navItems.map((item) => (
              <Link className="font-label border border-transparent px-3 py-2 text-xs uppercase tracking-[0.16em] text-[var(--on-surface-muted)] transition-colors hover:border-[var(--outline-variant)] hover:bg-[var(--surface-container-high)] hover:text-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-container)]" href={item.href} key={item.href}>
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-1 min-[450px]:gap-2">
            <LanguageSelector />
            <Link className="arcade-button inline-flex min-h-11 items-center justify-center px-2 py-2 text-[0.62rem] tracking-[0.04em] min-[450px]:px-3 min-[450px]:text-[0.68rem] lg:hidden" href="/dashboard">
              {nav("dashboard")}
            </Link>
            <Link className="arcade-button hidden px-4 py-2 text-xs lg:inline-flex" href="/login?next=/dashboard">
              {nav("discordOauth")}
            </Link>
          </div>
        </div>
        <nav aria-label={nav("aria")} className="mx-auto flex max-w-[1280px] gap-2 overflow-x-auto border-t border-[var(--outline-variant)] px-3 py-2 md:px-10 lg:hidden">
          {navItems.map((item) => (
            <Link className="font-label inline-flex min-h-11 shrink-0 items-center border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-3 text-[0.62rem] uppercase tracking-[0.12em] text-[var(--on-surface-muted)] transition-colors hover:border-[var(--secondary-container)] hover:text-[var(--secondary-container)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-container)]" href={item.href} key={item.href}>
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <section className="relative z-10 mx-auto grid min-h-[calc(100vh-4.5rem)] max-w-[1280px] min-w-0 items-center gap-8 px-4 py-12 md:px-10 lg:grid-cols-12 lg:py-16" id="top">
        <div className="min-w-0 lg:col-span-6">
          <p className="font-label cyan-glow-text break-words text-xs uppercase tracking-[0.12em] text-[var(--secondary-container)] min-[450px]:tracking-[0.2em]">
            <span className="text-[var(--secondary-container)]">$</span> {t("heroKicker")}
          </p>

          <h1 className="font-display terminal-glow-text mt-6 max-w-full text-balance text-[2rem] font-extrabold uppercase leading-[1.08] tracking-[-0.055em] text-[var(--secondary)] [overflow-wrap:anywhere] min-[450px]:text-4xl sm:text-5xl lg:text-6xl lg:leading-[1.03]">
            {t("heroTitle")}<span className="cursor-blink text-[var(--primary)]">_</span>
          </h1>

          <p className="mt-6 max-w-2xl text-pretty text-base leading-8 text-[var(--on-surface-muted)] [overflow-wrap:anywhere] md:text-lg">{t("heroCopy")}</p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link className="arcade-button inline-flex min-h-12 items-center justify-center px-7 py-3 text-sm" href="/dashboard">
              {t("dashboardCta")}
            </Link>
            <Link className="arcade-button arcade-button-secondary inline-flex min-h-12 items-center justify-center px-7 py-3 text-sm" href="/login?next=/dashboard">
              {t("inviteCta")}
            </Link>
          </div>

          <aside aria-labelledby="access-notice-title" className="crt-panel corner-brackets neon-cyan-border mt-6 max-w-2xl p-4">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center border border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)]">
                <SystemIcon name="lock" />
              </span>
              <div className="min-w-0">
                <p className="font-label text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--warning)]">{t("accessNotice.label")}</p>
                <h2 className="font-display mt-2 text-xl font-bold uppercase text-[var(--secondary)]" id="access-notice-title">{t("accessNotice.title")}</h2>
                <p className="mt-2 text-sm leading-6 text-[var(--on-surface-muted)]">{t("accessNotice.copy")}</p>
                <p className="font-label mt-3 text-xs leading-5 text-[var(--secondary-container)]">&gt; {t("accessNotice.contact")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {creatorLinks.map((link) => (
                    <a aria-label={t("accessNotice.creatorLinkAria", { name: link.label })} className="font-label inline-flex min-h-11 items-center border border-[var(--outline-variant)] px-3 text-xs uppercase tracking-[0.1em] text-[var(--on-surface-muted)] transition-colors hover:border-[var(--secondary-container)] hover:text-[var(--secondary-container)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-container)]" href={link.href} key={link.label} rel="noopener noreferrer" target="_blank">
                      [ {link.label} ↗ ]
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </aside>

          <div className="mt-8 grid max-w-2xl min-w-0 gap-3 sm:grid-cols-3">
            <Metric label="SYSTEM" value="ONLINE" />
            <Metric label="COMMANDS" value="06" />
            <Metric label="QUEUE_MODE" value="GUILD" />
          </div>
        </div>

        <div className="relative min-w-0 lg:col-span-6">
          <div className="absolute inset-0 bg-[var(--primary-container)] opacity-10 blur-3xl" />
          <div className="crt-panel corner-brackets neon-purple-border relative mx-auto w-full max-w-md p-4">
            <div className="flex items-center justify-between border-b border-[rgba(188,19,254,0.32)] pb-3">
              <span className="font-label text-xs uppercase tracking-[0.18em] text-[var(--secondary-container)]">{t("nowPlaying")}</span>
              <EqualizerMini />
            </div>

            <div className="mt-5 flex items-center gap-4">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden border border-[var(--outline)] bg-[var(--surface-variant)]">
                <Image alt={t("mascotAlt")} className="object-cover object-[50%_58%] mix-blend-screen" fill sizes="80px" src={ratLogo} />
              </div>
              <div className="min-w-0">
                <h2 className="font-display truncate text-xl font-bold text-[var(--secondary)]">Cyberpunk Synthwave Mix 2077</h2>
                <p className="font-label mt-2 text-[0.68rem] uppercase tracking-[0.18em] text-[var(--on-surface-muted)]">DJ_NEON_RAT // 01:04:22</p>
              </div>
            </div>

            <div className="mt-7">
              <div className="h-1 bg-[var(--surface-container-highest)]">
                <div className="h-full w-1/3 bg-[var(--secondary-container)] shadow-[0_0_12px_rgba(0,251,251,0.72)]" />
              </div>
              <div className="font-label mt-3 flex justify-between text-[0.68rem] tabular-nums text-[var(--outline)]">
                <span>21:14</span>
                <span>01:04:22</span>
              </div>
            </div>

            <div className="mt-6 flex justify-center gap-5 text-[var(--primary)]">
              <PlayerIcon type="prev" />
              <PlayerIcon type="pause" primary />
              <PlayerIcon type="next" />
            </div>
            <p className="font-label mt-4 text-center text-[0.62rem] uppercase tracking-[0.14em] text-[var(--outline)]">{t("playerDemoLabel")}</p>

            <div className="absolute -bottom-7 -right-5 hidden h-24 w-24 border border-[var(--secondary-container)] bg-[var(--surface)] p-1 shadow-[0_0_14px_rgba(0,251,251,0.5)] sm:block">
              <Image alt={t("neonRatAlt")} className="object-cover object-[50%_58%] mix-blend-screen" fill sizes="96px" src={ratLogo} />
            </div>
          </div>
        </div>
      </section>

      <section className="relative z-10 mx-auto max-w-[1280px] px-4 py-16 md:px-10" id="features">
        <SectionTitle icon="memory" eyebrow={t("featuresEyebrow")} title={t("featuresTitle")} />
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
              <article className="crt-panel corner-brackets group p-5 transition-colors duration-200 hover:border-[var(--primary-container)] hover:bg-[rgba(188,19,254,0.06)]" key={feature.title}>
              <div className={`mb-5 flex h-12 w-12 items-center justify-center border ${feature.tone === "cyan" ? "border-[var(--secondary-container)] bg-[var(--secondary-soft)] text-[var(--secondary-container)]" : "border-[var(--primary-container)] bg-[var(--primary-soft)] text-[var(--primary)]"}`}>
                <SystemIcon name={feature.icon} />
              </div>
              <h3 className="font-display break-words text-xl font-bold text-[var(--secondary)]">{feature.title}</h3>
              <p className="mt-3 text-sm leading-7 text-[var(--on-surface-muted)]">{feature.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="relative z-10 mx-auto grid max-w-[1280px] gap-6 px-4 py-16 md:px-10 lg:grid-cols-[minmax(0,1fr)_360px]" id="player">
        <div className="crt-panel neon-cyan-border p-5">
          <div className="flex flex-col gap-4 border-b border-[var(--outline-variant)] pb-5 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="font-label text-xs uppercase tracking-[0.18em] text-[var(--secondary-container)]">{t("audioConsole")}</p>
              <h2 className="font-display terminal-glow-text mt-3 text-3xl font-extrabold uppercase tracking-[-0.04em] text-[var(--secondary)] md:text-4xl">{t("playerTitle")}</h2>
            </div>
            <BotStatusCard />
          </div>

          <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
            <div className="border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="font-label text-xs uppercase tracking-[0.12em] text-[var(--primary)] sm:tracking-[0.18em]">{t("queueBuffer")}</span>
                <span className="font-label text-xs uppercase tracking-[0.12em] text-[var(--secondary-container)] sm:tracking-[0.18em]">SYNCED</span>
              </div>
              <div className="mt-5 space-y-3">
                {queueRows.map((row) => (
                  <div className="grid gap-2 border border-[var(--outline-variant)] bg-[var(--surface-container-low)] p-3 text-sm md:grid-cols-[40px_92px_minmax(0,1fr)_64px] md:items-center" key={row.index}>
                    <span className="font-label text-[var(--outline)]">&gt; {row.index}</span>
                    <span className="font-label text-[0.68rem] uppercase tracking-[0.1em] text-[var(--secondary-container)] sm:tracking-[0.14em]">[{row.status}]</span>
                    <span className="truncate font-bold text-[var(--on-surface)]">{row.title}</span>
                    <span className="font-label tabular-nums text-[var(--outline)]">{row.time}</span>
                    <span className="font-label text-[0.68rem] text-[var(--on-surface-muted)] md:col-start-3">{t("requestedBy")}:{row.user}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] p-5">
              <p className="font-label text-xs uppercase tracking-[0.18em] text-[var(--primary)]">{t("signal")}</p>
              <div className="mt-5 flex h-44 items-end justify-between gap-2 border border-[var(--outline-variant)] bg-[linear-gradient(180deg,rgba(188,19,254,0.08),rgba(14,14,14,0.2))] p-4">
                {[44, 72, 36, 88, 58, 96, 48, 76, 64, 86, 42, 70].map((height, index) => (
                  <span className="w-full bg-[linear-gradient(180deg,var(--secondary-container),var(--primary-container))] opacity-80 shadow-[0_0_12px_rgba(0,251,251,0.24)]" key={`${height}-${index}`} style={{ height: `${height}%` }} />
                ))}
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <SignalStat label="VOL" value="72%" />
                <SignalStat label="MODE" value="LOOP_OFF" />
                <SignalStat label="GUILD" value="DEMO" />
                <SignalStat label="SRC" value="YOUTUBE" />
              </div>
            </div>
          </div>
        </div>

        <aside className="crt-panel p-5" id="commands">
          <p className="font-label text-xs uppercase tracking-[0.18em] text-[var(--secondary-container)]">{t("commandLine")}</p>
          <div className="mt-5 space-y-3">
            {commandRows.map((command) => (
              <div className="border-b border-[var(--outline-variant)] pb-3 font-mono text-sm text-[var(--on-surface-muted)]" key={command}>
                <span className="text-[var(--secondary-container)]">$</span> {command}
              </div>
            ))}
          </div>
          <Link className="arcade-button arcade-button-secondary mt-7 inline-flex w-full justify-center px-5 py-3 text-xs" href="/login?next=/dashboard">
            {t("connectBot")}
          </Link>
        </aside>
      </section>

      <footer className="relative z-10 border-t border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] px-4 py-8 shadow-[0_-5px_15px_rgba(0,221,221,0.16)] md:px-10">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <p className="font-label text-xs uppercase tracking-[0.18em] text-[var(--secondary)]">{t("footerStatus")}</p>
          <div className="font-label flex flex-wrap gap-5 text-xs uppercase tracking-[0.14em]">
            {creatorLinks.map((link) => (
              <a aria-label={t("accessNotice.creatorLinkAria", { name: link.label })} className="text-[var(--on-surface-muted)] transition-colors hover:text-[var(--secondary-container)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--secondary-container)]" href={link.href} key={link.label} rel="noopener noreferrer" target="_blank">{link.label} ↗</a>
            ))}
          </div>
        </div>
      </footer>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="crt-panel p-4">
      <p className="font-label text-[0.64rem] uppercase tracking-[0.12em] text-[var(--outline)] sm:tracking-[0.2em]">{label}</p>
      <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-[var(--secondary)]">{value}</p>
    </div>
  );
}

function SectionTitle({ eyebrow, icon, title }: { eyebrow: string; icon: string; title: string }) {
  return (
    <div className="mb-8 flex items-center gap-4 border-b border-[var(--outline-variant)] pb-3">
      <span className="flex h-10 w-10 items-center justify-center border border-[var(--secondary-container)] text-[var(--secondary-container)]">
        <SystemIcon name={icon} />
      </span>
      <div>
        <p className="font-label text-xs uppercase tracking-[0.12em] text-[var(--secondary-container)] sm:tracking-[0.18em]">{eyebrow}</p>
        <h2 className="font-display mt-1 text-2xl font-bold uppercase text-[var(--secondary)]">{title}</h2>
      </div>
    </div>
  );
}

function EqualizerMini() {
  return (
    <div aria-hidden="true" className="flex h-5 items-end gap-1 text-[var(--primary)]">
      {[35, 72, 48, 90, 58].map((height, index) => (
        <span className="w-1 bg-current shadow-[0_0_8px_currentColor]" key={`${height}-${index}`} style={{ height: `${height}%` }} />
      ))}
    </div>
  );
}

function PlayerIcon({ primary, type }: { primary?: boolean; type: "next" | "pause" | "prev" }) {
  return (
    <span aria-hidden="true" className={`border border-[var(--outline-variant)] p-3 ${primary ? "text-[var(--secondary-container)] shadow-[0_0_12px_rgba(0,251,251,0.35)]" : ""}`}>
      <svg aria-hidden="true" className={primary ? "h-7 w-7" : "h-5 w-5"} fill="none" viewBox="0 0 24 24">
        {type === "prev" ? <path d="M18 6l-8 6 8 6V6zM7 6v12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /> : null}
        {type === "pause" ? <path d="M9 5v14M15 5v14" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" /> : null}
        {type === "next" ? <path d="M6 6l8 6-8 6V6zM17 6v12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /> : null}
      </svg>
    </span>
  );
}

function SignalStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-[var(--outline-variant)] bg-[var(--surface-container-low)] p-3">
      <p className="font-label text-[0.62rem] uppercase tracking-[0.18em] text-[var(--outline)]">{label}</p>
      <p className="font-label mt-2 text-sm font-bold tabular-nums text-[var(--secondary)]">{value}</p>
    </div>
  );
}

function SystemIcon({ name }: { name: string }) {
  const props = {
    "aria-hidden": true,
    className: "h-5 w-5",
    fill: "none",
    viewBox: "0 0 24 24",
  };

  switch (name) {
    case "hub":
      return <svg {...props}><path d="M12 6v12M6 12h12M7 7l10 10M17 7L7 17" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>;
    case "memory":
      return <svg {...props}><path d="M7 5h10a2 2 0 012 2v10a2 2 0 01-2 2H7a2 2 0 01-2-2V7a2 2 0 012-2zM9 9h6v6H9V9zM3 9h2M3 15h2M19 9h2M19 15h2M9 3v2M15 3v2M9 19v2M15 19v2" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" /></svg>;
    case "lock":
      return <svg {...props}><rect height="10" rx="1" width="14" x="5" y="11" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" /><path d="M8 11V8a4 4 0 018 0v3M12 15v2" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>;
    case "monitor_heart":
      return <svg {...props}><path d="M4 5h16v11H4V5zM9 20h6M12 16v4M7 11h3l1-2 2 4 1-2h3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg>;
    case "queue_music":
      return <svg {...props}><path d="M4 7h10M4 12h9M4 17h6M17 6v10.5a2.5 2.5 0 11-1-2V8l5-1.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>;
    case "search":
      return <svg {...props}><path d="M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM16 16l4 4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>;
    case "terminal":
      return <svg {...props}><path d="M4 5h16v14H4V5zM7 9l3 3-3 3M12 15h5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg>;
    case "tune":
      return <svg {...props}><path d="M4 7h10M18 7h2M4 12h2M10 12h10M4 17h12M6 5v4M16 15v4M8 10v4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg>;
    default:
      return <svg {...props}><path d="M13 2L4 14h7l-1 8 10-13h-7V2z" fill="currentColor" /></svg>;
  }
}
