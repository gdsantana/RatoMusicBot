import Image from "next/image";
import { BotStatusCard } from "@/components/bot-status-card";
import ratLogo from "../../rato branco enhanced.png";

type ControlIconName = "loop" | "pause" | "play" | "resume" | "skip" | "stop";

const navItems = ["Sistema", "Player", "Fluxo"];

const metrics = [
  { label: "Latencia alvo", value: "<120ms" },
  { label: "Rotas prontas", value: "01" },
  { label: "Comandos", value: "06" },
];

const controlButtons: Array<{ description: string; icon: ControlIconName; label: string }> = [
  { description: "Iniciar trilha", icon: "play", label: "Play" },
  { description: "Congelar cena", icon: "pause", label: "Pause" },
  { description: "Retomar clima", icon: "resume", label: "Resume" },
  { description: "Proxima faixa", icon: "skip", label: "Skip" },
  { description: "Encerrar ritual", icon: "stop", label: "Stop" },
  { description: "Loop arcano", icon: "loop", label: "Loop" },
];

const queueItems = [
  { label: "Combat Music", title: "Catacomb Pulse", time: "03:42" },
  { label: "Atmospheric", title: "Rain Over Neverwinter", time: "08:16" },
  { label: "Boss Fight", title: "The Lich Opens His Eyes", time: "05:09" },
];

const flowCards = [
  { label: "01", title: "Dashboard", copy: "Interface web envia comandos seguros para as rotas internas do Next.js." },
  { label: "02", title: "Backend Next", copy: "As rotas em /api protegem a comunicacao e isolam a URL interna do bot." },
  { label: "03", title: "Bot Discord", copy: "A API HTTP do bot executa acoes de musica na guilda conectada." },
];

export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_12%,rgba(255,169,254,0.18),transparent_28rem),radial-gradient(circle_at_82%_26%,rgba(113,6,243,0.22),transparent_30rem),linear-gradient(180deg,transparent,rgba(14,14,17,0.72)_72%)]" />
      <div className="pointer-events-none absolute left-1/2 top-24 h-72 w-72 -translate-x-1/2 rounded-full bg-[var(--primary)] opacity-10 blur-3xl" />

      <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-4 sm:px-6 lg:px-8">
        <nav className="sticky top-4 z-20 flex items-center justify-between gap-4 rounded-[1.75rem] border border-[color:var(--stone-line)] bg-[rgba(14,14,17,0.72)] px-4 py-3 shadow-[0_18px_70px_rgba(0,0,0,0.38)] backdrop-blur-xl">
          <a className="group flex min-w-0 items-center gap-3 rounded-full outline-none transition-[opacity] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)]" href="#system">
            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-2xl border border-[color:var(--primary-glow)] bg-black shadow-[0_0_24px_var(--primary-glow)]">
              <Image alt="RatoMusicBot" className="object-cover object-[50%_58%] transition-[scale] duration-300 group-hover:scale-105" fill sizes="44px" src={ratLogo} />
            </span>
            <span className="min-w-0">
              <span className="font-display block truncate text-sm font-extrabold tracking-tight text-[var(--on-surface)]">RatoMusicBot</span>
              <span className="font-label block truncate text-[0.65rem] uppercase tracking-[0.28em] text-[var(--primary-bright)]">Dungeon Bard</span>
            </span>
          </a>

          <div className="hidden items-center gap-1 rounded-full border border-[color:var(--stone-line)] bg-[var(--surface-container-lowest)] p-1 md:flex">
            {navItems.map((item) => (
              <a className="rounded-full px-4 py-2 text-sm font-medium text-[var(--on-surface-muted)] outline-none transition-[background-color,color] duration-200 hover:bg-[var(--primary-soft)] hover:text-[var(--on-surface)] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)]" href={`#${item.toLowerCase()}`} key={item}>
                {item}
              </a>
            ))}
          </div>

          <a className="hidden rounded-full bg-[var(--primary)] px-5 py-2.5 text-sm font-bold text-[var(--on-primary)] shadow-[0_0_24px_var(--primary-glow)] outline-none transition-[box-shadow,filter,scale] duration-200 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96] sm:inline-flex" href="#player">
            Abrir painel
          </a>
        </nav>

        <section className="grid min-h-[calc(100vh-8rem)] items-center gap-6 py-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)] lg:py-10" id="system">
          <div className="space-y-8">
            <div className="inline-flex items-center gap-3 rounded-full border border-[color:var(--primary-glow)] bg-[var(--primary-soft)] px-4 py-2 text-[var(--primary-bright)] shadow-[0_0_28px_rgba(240,70,255,0.1)]">
              <span className="h-2 w-2 rounded-full bg-[var(--primary-bright)] shadow-[0_0_16px_var(--primary)]" />
              <span className="font-label text-xs uppercase tracking-[0.24em]">Neo-fantasy command center</span>
            </div>

            <div className="max-w-3xl space-y-5">
              <h1 className="font-display text-balance text-5xl font-extrabold tracking-[-0.05em] text-[var(--on-surface)] sm:text-6xl lg:text-7xl">
                Controle a trilha da campanha como uma mesa de mestre.
              </h1>
              <p className="max-w-2xl text-pretty text-lg leading-8 text-[var(--on-surface-muted)]">
                Um dashboard elegante para transformar comandos do Discord em cenas sonoras: magia, combate, pausa dramatica e fluxo operacional em uma interface obsidiana.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <a className="inline-flex min-h-12 items-center justify-center rounded-full bg-[var(--primary)] px-6 py-3 font-bold text-[var(--on-primary)] shadow-[0_0_28px_var(--primary-glow)] outline-none transition-[box-shadow,filter,scale] duration-200 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" href="#player">
                Entrar no painel
              </a>
              <a className="inline-flex min-h-12 items-center justify-center rounded-full border border-[color:var(--outline-variant)] bg-[var(--surface-glass)] px-6 py-3 font-semibold text-[var(--on-surface)] outline-none transition-[background-color,border-color,color,scale] duration-200 hover:border-[color:var(--primary-glow)] hover:bg-[var(--primary-soft)] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" href="#fluxo">
                Ver arquitetura
              </a>
            </div>

            <div className="grid max-w-2xl gap-3 sm:grid-cols-3">
              {metrics.map((metric) => (
                <div className="rounded-3xl border border-[color:var(--stone-line)] bg-[var(--surface-glass)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]" key={metric.label}>
                  <p className="font-label text-[0.65rem] uppercase tracking-[0.22em] text-[color:var(--outline)]">{metric.label}</p>
                  <p className="mt-2 text-2xl font-black tabular-nums text-[var(--on-surface)]">{metric.value}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-5 rounded-[2rem] bg-[conic-gradient(from_160deg,rgba(240,70,255,0.2),rgba(113,6,243,0.08),transparent,rgba(240,70,255,0.18))] blur-2xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-[color:var(--stone-line)] bg-[linear-gradient(145deg,var(--surface-container-high),var(--surface-container-lowest))] p-5 shadow-[0_26px_90px_rgba(0,0,0,0.48)]">
              <div className="relative min-h-[26rem] overflow-hidden rounded-[1.35rem] border border-[color:var(--outline-variant)] bg-black">
                <Image alt="Mascote rato magenta do RatoMusicBot" className="object-cover object-[50%_58%] opacity-95 mix-blend-screen drop-shadow-[0_0_38px_rgba(240,70,255,0.62)]" fill priority sizes="(min-width: 1024px) 42vw, 92vw" src={ratLogo} />
                <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.04),rgba(14,14,17,0.54)),radial-gradient(circle_at_50%_52%,transparent,rgba(0,0,0,0.46)_72%)]" />
                <div className="absolute left-4 right-4 top-4 flex items-center justify-between gap-3">
                  <span className="font-label rounded-full border border-[color:var(--primary-glow)] bg-black/50 px-3 py-1.5 text-[0.65rem] uppercase tracking-[0.22em] text-[var(--primary-bright)] backdrop-blur">Rat Pulse</span>
                  <span className="rounded-full border border-[color:var(--stone-line)] bg-[var(--surface-glass)] px-3 py-1.5 text-xs font-semibold text-[var(--on-surface)] backdrop-blur">v0.1 web</span>
                </div>
                <div className="absolute bottom-4 left-4 right-4">
                  <BotStatusCard />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]" id="player">
          <aside className="rounded-[1.75rem] border border-[color:var(--stone-line)] bg-[var(--surface-glass)] p-5 shadow-[0_18px_60px_rgba(0,0,0,0.32)] backdrop-blur-xl">
            <p className="font-label text-xs uppercase tracking-[0.24em] text-[var(--primary-bright)]">Guild Session</p>
            <h2 className="font-display mt-3 text-2xl font-bold tracking-tight text-[var(--on-surface)]">Painel da mesa</h2>
            <p className="mt-3 text-sm leading-6 text-[var(--on-surface-muted)]">Preparado para comandos de musica por servidor, com Supabase e permissoes chegando depois.</p>

            <div className="mt-6 space-y-3">
              {queueItems.map((item) => (
                <div className="rounded-2xl border border-[color:var(--stone-line)] bg-[var(--surface-container-lowest)] p-4" key={item.title}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-label text-[0.62rem] uppercase tracking-[0.2em] text-[var(--secondary-bright)]">{item.label}</span>
                    <span className="text-xs tabular-nums text-[color:var(--outline)]">{item.time}</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-[var(--on-surface)]">{item.title}</p>
                </div>
              ))}
            </div>
          </aside>

          <div className="rounded-[2rem] border border-[color:var(--stone-line)] bg-[linear-gradient(145deg,var(--surface-container),var(--surface-container-low))] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.42)]">
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="relative overflow-hidden rounded-[1.5rem] border border-[color:var(--outline-variant)] bg-[var(--surface-container-lowest)] p-6">
                <div className="absolute inset-y-6 left-0 w-1 rounded-full bg-[var(--primary)] shadow-[0_0_22px_var(--primary-glow)]" />
                <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="font-label text-xs uppercase tracking-[0.24em] text-[var(--primary-bright)]">Tocando agora</p>
                    <h2 className="font-display mt-4 text-balance text-4xl font-extrabold tracking-[-0.04em] text-[var(--on-surface)]">The Rat King Enters The Tavern</h2>
                    <p className="mt-3 max-w-xl text-pretty leading-7 text-[var(--on-surface-muted)]">Faixa atmosferica para transicao de cena, com volume e fila prontos para serem conectados aos endpoints do bot.</p>
                  </div>
                  <span className="w-fit rounded-full border border-[color:var(--primary-glow)] bg-[var(--primary-soft)] px-4 py-2 text-sm font-semibold text-[var(--primary-bright)]">Atmospheric</span>
                </div>

                <div className="mt-8">
                  <div className="flex items-center justify-between text-xs tabular-nums text-[color:var(--outline)]">
                    <span>01:18</span>
                    <span>04:32</span>
                  </div>
                  <div className="mt-3 h-3 rounded-full bg-[var(--surface-container-highest)] p-1">
                    <div className="relative h-full w-[34%] rounded-full bg-[var(--primary)] shadow-[0_0_18px_var(--primary-glow)]">
                      <span className="absolute right-0 top-1/2 h-5 w-5 -translate-y-1/2 translate-x-1/2 rounded-full border border-[rgba(255,255,255,0.4)] bg-[var(--primary-bright)] shadow-[0_0_20px_var(--primary)]" />
                    </div>
                  </div>
                </div>

                <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {controlButtons.map((control) => (
                    <button className="group min-h-24 rounded-3xl border border-[color:var(--stone-line)] bg-[var(--surface-container-low)] p-4 text-left outline-none transition-[background-color,border-color,box-shadow,scale,color] duration-200 hover:border-[color:var(--primary-glow)] hover:bg-[var(--primary-soft)] hover:shadow-[0_0_22px_rgba(240,70,255,0.12)] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96] disabled:cursor-not-allowed" disabled key={control.label} type="button">
                      <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[color:var(--outline-variant)] bg-[var(--surface-container-high)] text-[var(--primary-bright)] transition-[border-color,background-color] duration-200 group-hover:border-[color:var(--primary-glow)] group-hover:bg-[var(--surface-container-highest)]">
                        <ControlIcon name={control.icon} />
                      </span>
                      <span className="mt-4 block font-bold text-[var(--on-surface)]">{control.label}</span>
                      <span className="mt-1 block text-sm text-[var(--on-surface-muted)]">{control.description}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-[1.5rem] border border-[color:var(--stone-line)] bg-[var(--surface-container-lowest)] p-5">
                <p className="font-label text-xs uppercase tracking-[0.24em] text-[var(--secondary-bright)]">Audio signal</p>
                <div className="mt-6 flex h-44 items-end justify-between gap-2 rounded-3xl border border-[color:var(--stone-line)] bg-[linear-gradient(180deg,rgba(255,169,254,0.08),rgba(14,14,17,0.2))] p-4">
                  {[44, 72, 36, 88, 58, 96, 48, 76, 64, 86, 42, 70].map((height, index) => (
                    <span className="w-full rounded-full bg-[linear-gradient(180deg,var(--primary-bright),var(--secondary))] opacity-80 shadow-[0_0_16px_rgba(240,70,255,0.18)]" key={`${height}-${index}`} style={{ height: `${height}%` }} />
                  ))}
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <SignalStat label="Volume" value="72%" />
                  <SignalStat label="Modo" value="Loop off" />
                  <SignalStat label="Guilda" value="Demo" />
                  <SignalStat label="Fonte" value="YouTube" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 pb-12 md:grid-cols-3" id="fluxo">
          {flowCards.map((card) => (
            <article className="rounded-[1.5rem] border border-[color:var(--stone-line)] bg-[var(--surface-glass)] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur" key={card.label}>
              <span className="font-label text-xs uppercase tracking-[0.24em] text-[var(--primary-bright)]">{card.label}</span>
              <h3 className="font-display mt-5 text-2xl font-bold text-[var(--on-surface)]">{card.title}</h3>
              <p className="mt-3 text-pretty leading-7 text-[var(--on-surface-muted)]">{card.copy}</p>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}

function SignalStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[color:var(--stone-line)] bg-[var(--surface-container-low)] p-3">
      <p className="font-label text-[0.62rem] uppercase tracking-[0.2em] text-[color:var(--outline)]">{label}</p>
      <p className="mt-2 text-sm font-bold tabular-nums text-[var(--on-surface)]">{value}</p>
    </div>
  );
}

function ControlIcon({ name }: { name: ControlIconName }) {
  const commonProps = {
    "aria-hidden": true,
    className: "h-5 w-5",
    fill: "none",
    viewBox: "0 0 24 24",
  };

  switch (name) {
    case "loop":
      return (
        <svg {...commonProps}>
          <path d="M17 3l4 4-4 4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
          <path d="M3 11V9a2 2 0 012-2h16" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
          <path d="M7 21l-4-4 4-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
          <path d="M21 13v2a2 2 0 01-2 2H3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
        </svg>
      );
    case "pause":
      return (
        <svg {...commonProps}>
          <path d="M8 5v14M16 5v14" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" />
        </svg>
      );
    case "play":
      return (
        <svg {...commonProps}>
          <path d="M8 5.5v13l11-6.5-11-6.5z" fill="currentColor" />
        </svg>
      );
    case "resume":
      return (
        <svg {...commonProps}>
          <path d="M5 12a7 7 0 111.75 4.63" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
          <path d="M5 17v-5h5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
          <path d="M11 8.5v7l5.5-3.5L11 8.5z" fill="currentColor" />
        </svg>
      );
    case "skip":
      return (
        <svg {...commonProps}>
          <path d="M5 6l8 6-8 6V6zM16 6v12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
        </svg>
      );
    case "stop":
      return (
        <svg {...commonProps}>
          <path d="M7 7h10v10H7z" fill="currentColor" />
        </svg>
      );
  }
}
