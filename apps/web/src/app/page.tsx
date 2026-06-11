import { BotStatusCard } from "@/components/bot-status-card";

const plannedControls = ["Play", "Pause", "Resume", "Skip", "Stop", "Loop"];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-10 px-6 py-8 sm:px-8 lg:px-10">
      <header className="flex flex-col gap-5 rounded-[2rem] border border-white/10 bg-white/[0.04] p-6 shadow-2xl shadow-black/30 backdrop-blur md:flex-row md:items-end md:justify-between md:p-8">
        <div className="max-w-2xl space-y-4">
          <p className="text-sm font-semibold uppercase tracking-[0.35em] text-lime-300">RatoMusicBot</p>
          <div className="space-y-3">
            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">Dashboard de controle do bot</h1>
            <p className="text-base leading-7 text-zinc-300 sm:text-lg">
              Frontend Next.js com backend interno preparado para receber acoes do usuario e repassar para a API HTTP do bot de musica.
            </p>
          </div>
        </div>
        <BotStatusCard />
      </header>

      <section className="grid gap-5 md:grid-cols-3">
        <article className="rounded-3xl border border-white/10 bg-zinc-950/60 p-6 md:col-span-2">
          <div className="space-y-3">
            <p className="text-sm font-medium uppercase tracking-[0.25em] text-zinc-500">Fluxo preparado</p>
            <h2 className="text-2xl font-semibold text-white">Usuario, dashboard, backend Next e bot</h2>
            <p className="leading-7 text-zinc-300">
              A tela chama as rotas em <code className="rounded bg-white/10 px-1.5 py-0.5 text-lime-200">/api</code> do Next. Essas rotas ficam responsaveis por chamar a API interna do bot usando a variavel <code className="rounded bg-white/10 px-1.5 py-0.5 text-lime-200">BOT_INTERNAL_API_URL</code>.
            </p>
          </div>
        </article>

        <article className="rounded-3xl border border-lime-300/20 bg-lime-300/10 p-6">
          <p className="text-sm font-medium uppercase tracking-[0.25em] text-lime-200">Proximo passo</p>
          <h2 className="mt-3 text-2xl font-semibold text-white">Supabase depois</h2>
          <p className="mt-3 leading-7 text-zinc-300">Autenticacao, banco e permissoes por servidor ficam fora deste setup inicial.</p>
        </article>
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium uppercase tracking-[0.25em] text-zinc-500">Controles planejados</p>
            <h2 className="mt-2 text-2xl font-semibold text-white">Player da guilda</h2>
          </div>
          <span className="rounded-full border border-cyan-300/30 bg-cyan-300/10 px-4 py-2 text-sm font-medium text-cyan-100">UI inicial</span>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {plannedControls.map((control) => (
            <button
              className="rounded-2xl border border-white/10 bg-zinc-950/70 px-4 py-4 text-left font-semibold text-zinc-300 transition hover:border-lime-300/40 hover:bg-lime-300/10 hover:text-white"
              disabled
              key={control}
              type="button"
            >
              {control}
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
