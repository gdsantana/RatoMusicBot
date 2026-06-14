import Image from "next/image";
import ratLogo from "../../../rato branco enhanced.png";
import { getSafeNextPath } from "@/lib/site-url";

type LoginPageProps = {
  searchParams?: Promise<{
    error?: string;
    next?: string;
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const next = getSafeNextPath(params?.next);

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(240,70,255,0.2),transparent_26rem),radial-gradient(circle_at_78%_30%,rgba(125,40,255,0.2),transparent_28rem)]" />
      <section className="relative w-full max-w-md overflow-hidden rounded-[2rem] border border-[color:var(--stone-line)] bg-[linear-gradient(145deg,var(--surface-container-high),var(--surface-container-lowest))] p-6 shadow-[0_28px_90px_rgba(0,0,0,0.48)]">
        <div className="absolute -right-16 -top-16 h-40 w-40 rounded-full bg-[var(--primary)] opacity-15 blur-3xl" />

        <div className="relative flex items-center gap-4">
          <span className="relative h-16 w-16 overflow-hidden rounded-3xl border border-[color:var(--primary-glow)] bg-black shadow-[0_0_28px_var(--primary-glow)]">
            <Image alt="RatoMusicBot" className="object-cover object-[50%_58%]" fill priority sizes="64px" src={ratLogo} />
          </span>
          <div>
            <p className="font-label text-xs uppercase tracking-[0.24em] text-[var(--primary-bright)]">Dashboard seguro</p>
            <h1 className="font-display mt-1 text-3xl font-extrabold tracking-[-0.04em] text-[var(--on-surface)]">Entrar no RatoMusicBot</h1>
          </div>
        </div>

        <p className="relative mt-6 text-pretty leading-7 text-[var(--on-surface-muted)]">
          Use sua conta Discord para acessar os servidores autorizados e controlar a trilha sonora da mesa.
        </p>

        {params?.error ? (
          <div className="relative mt-5 rounded-2xl border border-[rgba(255,180,171,0.35)] bg-[var(--danger-soft)] p-4 text-sm text-[var(--danger)]">
            {params.error}
          </div>
        ) : null}

        <form action="/auth/login" className="relative mt-7" method="post">
          <input name="next" type="hidden" value={next} />
          <button className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[var(--primary)] px-6 py-3 font-bold text-[var(--on-primary)] shadow-[0_0_28px_var(--primary-glow)] outline-none transition-[filter,scale] duration-200 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--primary-bright)] active:scale-[0.98]" type="submit">
            Entrar com Discord
          </button>
        </form>

        <p className="relative mt-5 text-center text-xs leading-5 text-[color:var(--outline)]">
          O login identifica sua conta. O acesso aos servidores ainda depende das permissoes configuradas no Supabase.
        </p>
      </section>
    </main>
  );
}
