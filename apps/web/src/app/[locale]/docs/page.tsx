import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { InstallCommand } from "@/components/install-command";
import { LanguageSelector } from "@/components/language-selector";
import { Link } from "@/i18n/navigation";

const sections = ["host", "database", "discord", "oauth", "install", "access", "update"] as const;
type Section = (typeof sections)[number];
const resources: Partial<Record<Section, [string, string][]>> = {
  database: [
    ["Supabase", "https://supabase.com/dashboard"],
    ["setup.sql", "https://github.com/gdsantana/RatoMusicBot/releases/latest/download/setup.sql"],
  ],
  discord: [["Discord Developer Portal", "https://discord.com/developers/applications"]],
  oauth: [["Discord OAuth", "https://supabase.com/docs/guides/auth/social-login/auth-discord"]],
  update: [["0005_soundpad.sql", "https://github.com/gdsantana/RatoMusicBot/releases/latest/download/0005_soundpad.sql"]],
  install: [["install.sh", "https://github.com/gdsantana/RatoMusicBot/releases/latest/download/install.sh"]],
};
const snippets: Partial<Record<Section, string>> = {
  host: "docker compose version\ndocker info",
  oauth: "Discord → https://PROJECT_REF.supabase.co/auth/v1/callback\nSupabase → https://music.example.com/auth/callback",
  update: "cd ~/rato-music\n./update-homelab.sh",
};

export async function generateMetadata() {
  const t = await getTranslations("guide");
  return { title: t("title") + " | RatoMusicBot", description: t("intro") };
}

export default function Documentation() {
  const t = useTranslations("guide");
  const codeStyle = "border-l-2 border-secondary bg-black/60 p-4 font-mono text-sm whitespace-pre-wrap break-all text-secondary";

  return (
    <main className="mx-auto max-w-6xl px-5 pb-24 sm:px-10">
      <header className="flex items-center justify-between border-b py-5">
        <Link href="/" className="terminal-glow-text flex items-center gap-2 font-display font-semibold text-primary"><ArrowLeft size={18} />RatoMusicBot</Link>
        <LanguageSelector />
      </header>
      <div className="grid items-start gap-10 pt-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-16 lg:pt-16">
        <nav className="lg:sticky lg:top-10" aria-label={t("index")}>
          <p className="mb-3 font-mono text-xs tracking-widest text-secondary uppercase">{t("index")}</p>
          {sections.map((id, i) => (
            <a key={id} className="flex gap-3 border-b py-3 text-sm hover:text-secondary" href={`#${id}`}>
              <span className="font-mono text-primary">0{i + 1}</span>{t(`${id}.title`)}
            </a>
          ))}
        </nav>
        <article className="min-w-0 max-w-[72ch] [overflow-wrap:anywhere]">
          <h1 className="terminal-glow-text text-3xl font-semibold text-balance text-primary md:text-5xl">{t("title")}</h1>
          <p className="mt-5 leading-7 text-muted-foreground">{t("intro")}</p>
          {sections.map((id, i) => (
            <section key={id} id={id} className="scroll-mt-6 space-y-5 border-b py-10">
              <h2 className="flex items-baseline gap-3 text-xl font-semibold md:text-2xl"><span className="font-mono text-sm text-primary">0{i + 1}</span>{t(`${id}.title`)}</h2>
              {resources[id] && <div className="flex flex-wrap gap-5">{resources[id].map(([name, href]) => (
                <a className="inline-flex items-center gap-1 text-sm text-secondary underline underline-offset-4" href={href} key={name}>{name}<ArrowUpRight size={16} /></a>
              ))}</div>}
              <ol className="list-decimal space-y-4 pl-6 leading-7 text-muted-foreground marker:text-primary">
                {(t.raw(`${id}.steps`) as string[]).map(step => <li key={step} className="pl-1">{step}</li>)}
              </ol>
              {snippets[id] && <pre className={codeStyle}><code>{snippets[id]}</code></pre>}
              {id === "install" && <InstallCommand />}
              {id === "access" && <Link className="inline-block text-secondary underline underline-offset-4" href="/login">{t("login")}</Link>}
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}
