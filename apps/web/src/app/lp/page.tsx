import type { Metadata } from "next";
import Image from "next/image";
import ratLogo from "../../../rato branco enhanced.png";

type IconName = "bolt" | "dashboard" | "discord" | "magic" | "queue" | "speed" | "volume";

const navItems = [
  { href: "#features", label: "Recursos" },
  { href: "#preview", label: "Preview" },
  { href: "#cta", label: "Entrar" },
];

const features: Array<{ copy: string; icon: IconName; title: string; highlighted?: boolean }> = [
  {
    copy: "Pause, pule e ajuste o clima da sessao sem interromper a call ou procurar comandos no chat.",
    icon: "speed",
    title: "Controle em tempo real",
  },
  {
    copy: "Uma fila visual para organizar trilhas de combate, exploracao e boss fight com leitura imediata.",
    highlighted: true,
    icon: "queue",
    title: "Fila compartilhada",
  },
  {
    copy: "A estetica de grimorio digital mantem o bot funcional, marcante e facil de usar no meio da partida.",
    icon: "magic",
    title: "Interface arcanista",
  },
];

const stats = [
  { label: "Guildas alvo", value: "10k+" },
  { label: "Comandos", value: "06" },
  { label: "Tema", value: "Dark" },
];

export const metadata: Metadata = {
  title: "Rato Music - O Som do Teu Servidor",
  description: "Landing page do RatoMusicBot para controle musical de servidores Discord.",
};

export default function LandingPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-[var(--surface)] text-[var(--on-surface)]">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(240,70,255,0.18),transparent_30rem),radial-gradient(circle_at_86%_22%,rgba(113,6,243,0.16),transparent_28rem),radial-gradient(circle_at_50%_100%,rgba(210,187,255,0.08),transparent_34rem)]" />
      <div className="pointer-events-none fixed inset-0 opacity-[0.045] [background-image:linear-gradient(rgba(255,255,255,0.7)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.7)_1px,transparent_1px)] [background-size:48px_48px]" />

      <header className="sticky top-0 z-50 border-b border-[color:var(--stone-line)] bg-[rgba(19,19,22,0.82)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10">
          <a className="group flex min-w-0 items-center gap-3 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)]" href="#top">
            <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-2xl border border-[color:var(--primary-glow)] bg-black shadow-[0_0_24px_var(--primary-glow)]">
              <Image alt="Logo Rato Music" className="object-cover object-[50%_58%] transition-[scale] duration-300 group-hover:scale-105" fill priority sizes="44px" src={ratLogo} />
            </span>
            <span className="min-w-0">
              <span className="font-display block truncate text-lg font-black tracking-tight text-[var(--primary-bright)] drop-shadow-[0_0_12px_rgba(240,70,255,0.42)]">Rato Music</span>
              <span className="font-label block text-[0.62rem] uppercase tracking-[0.24em] text-[var(--on-surface-muted)]">Dungeon bard bot</span>
            </span>
          </a>

          <nav aria-label="Navegacao da landing" className="hidden items-center gap-8 md:flex">
            {navItems.map((item) => (
              <a className="font-label rounded-full px-2 py-2 text-xs uppercase tracking-[0.22em] text-[var(--on-surface-muted)] outline-none transition-[color] duration-200 hover:text-[var(--primary-bright)] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)]" href={item.href} key={item.href}>
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <a className="hidden min-h-11 items-center justify-center rounded-full bg-[var(--primary)] px-5 py-2.5 text-sm font-extrabold text-[var(--on-primary)] shadow-[0_0_26px_var(--primary-glow)] outline-none transition-[filter,scale] duration-200 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96] sm:inline-flex" href="#cta">
              Add to Discord
            </a>
            <span className="relative h-10 w-10 overflow-hidden rounded-full border-2 border-[color:var(--primary-glow)] bg-[var(--surface-container-high)]">
              <Image alt="Avatar de usuario" className="object-cover" fill sizes="40px" src="/lp/user-avatar.png" />
            </span>
          </div>
        </div>
      </header>

      <section className="relative mx-auto grid min-h-[calc(100vh-5rem)] max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,0.88fr)] lg:px-10" id="top">
        <div className="relative z-10 space-y-8">
          <div className="inline-flex items-center gap-3 rounded-lg border border-[color:var(--primary-glow)] bg-[var(--primary-soft)] px-3 py-2 text-[var(--primary-bright)] shadow-[0_0_28px_rgba(240,70,255,0.1)]">
            <Icon name="bolt" />
            <span className="font-label text-xs uppercase tracking-[0.22em]">Chapter II: dashboard v2.0</span>
          </div>

          <div className="max-w-3xl space-y-5">
            <h1 className="font-display text-balance text-5xl font-black tracking-[-0.055em] text-[var(--on-surface)] sm:text-6xl lg:text-7xl lg:leading-[1.02]">
              Controle a musica do seu servidor Discord com <span className="text-[var(--primary-bright)] drop-shadow-[0_0_18px_rgba(240,70,255,0.5)]">magia</span>
            </h1>
            <p className="max-w-2xl text-pretty text-lg leading-8 text-[var(--on-surface-muted)]">
              A experiencia musical definitiva para sua comunidade. Audio em alta fidelidade, interface visual intuitiva e a energia de uma mesa de RPG em cada comando.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <a className="inline-flex min-h-14 items-center justify-center gap-3 rounded-xl bg-[var(--primary)] px-7 py-4 text-lg font-black text-[var(--on-primary)] shadow-[0_0_32px_var(--primary-glow)] outline-none transition-[filter,scale] duration-200 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" href="#cta">
              <Icon name="discord" />
              Adicionar ao Discord
            </a>
            <a className="inline-flex min-h-14 items-center justify-center gap-3 rounded-xl border-2 border-[color:var(--outline-variant)] bg-[rgba(31,31,34,0.62)] px-7 py-4 text-lg font-bold text-[var(--on-surface)] outline-none backdrop-blur-md transition-[background-color,border-color,scale] duration-200 hover:border-[color:var(--primary-glow)] hover:bg-[var(--primary-soft)] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" href="/">
              <Icon name="dashboard" />
              Abrir dashboard
            </a>
          </div>

          <div className="grid max-w-2xl gap-3 sm:grid-cols-3">
            {stats.map((stat) => (
              <div className="rounded-2xl border border-[color:var(--stone-line)] bg-[var(--surface-glass)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur" key={stat.label}>
                <p className="font-label text-[0.64rem] uppercase tracking-[0.2em] text-[color:var(--outline)]">{stat.label}</p>
                <p className="mt-2 text-2xl font-black tabular-nums text-[var(--on-surface)]">{stat.value}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-center">
          <div className="absolute h-[28rem] w-[28rem] rounded-full bg-[var(--primary)] opacity-15 blur-[88px]" />
          <div className="relative h-[30rem] w-full max-w-[34rem] animate-[lp-float_7s_ease-in-out_infinite] overflow-hidden rounded-[2rem] border border-[color:var(--primary-glow)] bg-black shadow-[0_0_52px_rgba(240,70,255,0.26)]">
            <Image alt="Mascote Rato Music" className="object-cover object-[50%_58%] opacity-95 mix-blend-screen drop-shadow-[0_0_42px_rgba(240,70,255,0.58)]" fill priority sizes="(min-width: 1024px) 42vw, 92vw" src={ratLogo} />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.02),rgba(19,19,22,0.55)),radial-gradient(circle_at_50%_48%,transparent,rgba(0,0,0,0.48)_72%)]" />
            <div className="absolute left-5 top-5 rounded-full border border-[color:var(--primary-glow)] bg-black/45 px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-[var(--primary-bright)] backdrop-blur">Rat Pulse</div>
          </div>
        </div>
      </section>

      <section className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-10" id="features">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <p className="font-label text-xs uppercase tracking-[0.24em] text-[var(--primary-bright)]">Recursos de elite</p>
          <h2 className="font-display mt-3 text-balance text-4xl font-black tracking-[-0.04em] text-[var(--on-surface)]">Ferramentas para orquestrar a atmosfera perfeita</h2>
          <p className="mt-4 text-pretty leading-7 text-[var(--on-surface-muted)]">A landing do Stitch foi portada para componentes Next.js, com tokens do DESIGN.md, glows magenta e superficies obsidianas.</p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {features.map((feature) => (
            <article className={`group relative overflow-hidden rounded-2xl border bg-[var(--surface-container)] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-1 ${feature.highlighted ? "border-[color:var(--primary-glow)] shadow-[0_0_24px_rgba(240,70,255,0.16)]" : "border-[color:var(--stone-line)] hover:border-[color:var(--primary-glow)]"}`} key={feature.title}>
              <div className="pointer-events-none absolute inset-0 opacity-[0.035] [background-image:linear-gradient(135deg,white_1px,transparent_1px)] [background-size:18px_18px]" />
              <div className={`relative flex h-12 w-12 items-center justify-center rounded-xl border ${feature.highlighted ? "border-[color:var(--primary-glow)] bg-[var(--primary-soft)] text-[var(--primary-bright)]" : "border-[color:var(--outline-variant)] bg-[var(--surface-container-highest)] text-[var(--primary-bright)] group-hover:bg-[var(--primary-soft)]"}`}>
                <Icon name={feature.icon} />
              </div>
              <h3 className={`font-display relative mt-6 text-2xl font-bold tracking-tight ${feature.highlighted ? "text-[var(--primary-bright)]" : "text-[var(--on-surface)]"}`}>{feature.title}</h3>
              <p className="relative mt-3 text-pretty leading-7 text-[var(--on-surface-muted)]">{feature.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="relative border-y border-[color:var(--stone-line)] bg-[var(--surface-container-lowest)] px-4 py-20 sm:px-6 lg:px-10" id="preview">
        <div className="mx-auto max-w-7xl">
          <div className="overflow-hidden rounded-2xl border border-[color:var(--primary-glow)] bg-[var(--surface-container)] shadow-[0_28px_90px_rgba(0,0,0,0.48),0_0_36px_rgba(240,70,255,0.12)]">
            <div className="flex items-center gap-3 border-b border-[color:var(--stone-line)] bg-[var(--surface-container-high)] p-4">
              <div className="flex gap-2">
                <span className="h-3 w-3 rounded-full bg-[var(--surface-bright)]" />
                <span className="h-3 w-3 rounded-full bg-[var(--surface-bright)]" />
                <span className="h-3 w-3 rounded-full bg-[var(--surface-bright)]" />
              </div>
              <div className="font-label mx-auto hidden w-72 rounded-full border border-[color:var(--stone-line)] bg-[var(--surface-container-lowest)] px-4 py-1.5 text-center text-[0.68rem] uppercase tracking-[0.18em] text-[var(--on-surface-muted)] sm:block">dashboard.ratomusic.io</div>
            </div>

            <div className="relative aspect-[16/10] min-h-[28rem] overflow-hidden lg:aspect-video">
              <Image alt="Preview de interface escura do dashboard Rato Music" className="object-cover brightness-[0.72] saturate-[0.9]" fill sizes="(min-width: 1024px) 1180px, 94vw" src="/lp/dashboard-preview.png" />
              <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(14,14,17,0.12),rgba(14,14,17,0.72))]" />

              <div className="absolute bottom-4 left-4 right-4 rounded-2xl border border-[color:var(--primary-glow)] bg-[rgba(31,31,34,0.82)] p-4 shadow-[0_0_24px_rgba(240,70,255,0.18)] backdrop-blur-xl md:bottom-6 md:left-6 md:right-6 md:p-6">
                <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-center gap-4">
                    <div className="relative h-16 w-16 overflow-hidden rounded-xl border border-[color:var(--primary-glow)] bg-[var(--primary-soft)]">
                      <Image alt="Capa de album" className="object-cover" fill sizes="64px" src="/lp/album-art.png" />
                    </div>
                    <div>
                      <h3 className="font-display text-xl font-black text-[var(--primary-bright)]">Midnight Drift</h3>
                      <p className="font-label mt-1 text-xs uppercase tracking-[0.2em] text-[var(--on-surface-muted)]">Vaporwave Collective</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-5 text-[var(--on-surface-muted)]">
                    <button aria-label="Faixa anterior" className="rounded-full p-2 outline-none transition-[color,scale] hover:text-[var(--primary-bright)] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" type="button">
                      <SkipBackIcon />
                    </button>
                    <button aria-label="Pausar faixa" className="rounded-full text-[var(--primary-bright)] outline-none transition-[filter,scale] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" type="button">
                      <PauseCircleIcon />
                    </button>
                    <button aria-label="Proxima faixa" className="rounded-full p-2 outline-none transition-[color,scale] hover:text-[var(--primary-bright)] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" type="button">
                      <SkipForwardIcon />
                    </button>
                  </div>

                  <div className="hidden min-w-44 items-center gap-3 md:flex">
                    <Icon name="volume" />
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-container-highest)]">
                      <div className="h-full w-3/4 rounded-full bg-[var(--primary)] shadow-[0_0_18px_var(--primary-glow)]" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="relative px-4 py-24 text-center sm:px-6 lg:px-10" id="cta">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--primary)] opacity-10 blur-3xl" />
        <div className="relative mx-auto max-w-3xl">
          <h2 className="font-display text-balance text-5xl font-black tracking-[-0.05em] text-[var(--on-surface)]">Pronto para elevar o som?</h2>
          <p className="mx-auto mt-5 max-w-2xl text-pretty text-lg leading-8 text-[var(--on-surface-muted)]">Junte-se a guildas que usam o Rato Music para criar atmosfera lendaria, controlar a fila e manter a mesa imersa.</p>
          <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
            <a className="inline-flex min-h-14 items-center justify-center rounded-xl bg-[var(--primary)] px-8 py-4 text-lg font-black text-[var(--on-primary)] shadow-[0_0_30px_var(--primary-glow)] outline-none transition-[filter,scale] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" href="/">
              Invocar agora
            </a>
            <a className="inline-flex min-h-14 items-center justify-center rounded-xl border border-[color:var(--outline-variant)] bg-[var(--surface-container-high)] px-8 py-4 text-lg font-bold text-[var(--on-surface)] outline-none transition-[background-color,border-color,scale] hover:border-[color:var(--primary-glow)] hover:bg-[var(--surface-container-highest)] focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.96]" href="/">
              Ver dashboard
            </a>
          </div>
        </div>
      </section>

      <footer className="relative border-t border-[color:var(--stone-line)] bg-[var(--surface-container-lowest)] px-4 py-10 sm:px-6 lg:px-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-display text-xl font-black tracking-tight text-[var(--primary-bright)]">Rato Music</p>
            <p className="font-label mt-2 text-xs uppercase tracking-[0.18em] text-[var(--on-surface-muted)]">2026 RatoMusicBot / Dungeon Bard Narrative</p>
          </div>
          <div className="flex flex-wrap gap-5">
            {['Terms', 'Privacy', 'Status', 'GitHub'].map((link) => (
              <a className="font-label text-xs uppercase tracking-[0.18em] text-[var(--on-surface-muted)] transition-[color] hover:text-[var(--primary-bright)]" href="#top" key={link}>
                {link}
              </a>
            ))}
          </div>
        </div>
      </footer>
    </main>
  );
}

function Icon({ name }: { name: IconName }) {
  const props = {
    "aria-hidden": true,
    className: "h-5 w-5 shrink-0",
    fill: "none",
    viewBox: "0 0 24 24",
  };

  switch (name) {
    case "bolt":
      return (
        <svg {...props}>
          <path d="M13 2L4 14h7l-1 8 10-13h-7l0-7z" fill="currentColor" />
        </svg>
      );
    case "dashboard":
      return (
        <svg {...props}>
          <path d="M4 5h7v6H4V5zm9 0h7v4h-7V5zM4 13h7v6H4v-6zm9-2h7v8h-7v-8z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" />
        </svg>
      );
    case "discord":
      return (
        <svg {...props}>
          <path d="M8.5 8.5c2.3-.8 4.7-.8 7 0m-8.2-2A13 13 0 015.2 16c2.1 1.5 4.2 2.1 6.8 2.1s4.7-.6 6.8-2.1a13 13 0 01-2.1-9.5A9.6 9.6 0 0014.5 5l-.4.8a10 10 0 00-4.2 0L9.5 5a9.6 9.6 0 00-2.2 1.5z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
          <path d="M9.5 13h.01M14.5 13h.01" stroke="currentColor" strokeLinecap="round" strokeWidth="2.6" />
        </svg>
      );
    case "magic":
      return (
        <svg {...props}>
          <path d="M5 19l9-9m-1.5-3.5l5-1.5-1.5 5m-9.5-2L5 5 3.5 8M20 16l-2 1 2 1 1 2 1-2 2-1-2-1-1-2-1 2z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
        </svg>
      );
    case "queue":
      return (
        <svg {...props}>
          <path d="M4 7h10M4 12h12M4 17h8" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
          <path d="M17 15v4l4-2-4-2zM18 5v5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
        </svg>
      );
    case "speed":
      return (
        <svg {...props}>
          <path d="M5.6 16.8A8 8 0 1118.4 17M12 13l4-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
          <path d="M10 17h4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
        </svg>
      );
    case "volume":
      return (
        <svg {...props}>
          <path d="M4 10v4h3l4 3V7l-4 3H4zM15 9a4 4 0 010 6M18 6a8 8 0 010 12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
        </svg>
      );
  }
}

function PauseCircleIcon() {
  return (
    <svg aria-hidden="true" className="h-14 w-14" fill="none" viewBox="0 0 24 24">
      <circle cx="12" cy="12" fill="currentColor" opacity="0.18" r="10" />
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9.5 8.5v7M14.5 8.5v7" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
}

function SkipBackIcon() {
  return (
    <svg aria-hidden="true" className="h-8 w-8" fill="none" viewBox="0 0 24 24">
      <path d="M18 6l-8 6 8 6V6zM7 6v12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

function SkipForwardIcon() {
  return (
    <svg aria-hidden="true" className="h-8 w-8" fill="none" viewBox="0 0 24 24">
      <path d="M6 6l8 6-8 6V6zM17 6v12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}
