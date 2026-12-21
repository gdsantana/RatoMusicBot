"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const commands = {
  curl: "curl -fsSL https://github.com/gdsantana/RatoMusicBot/releases/latest/download/install.sh | bash",
  gh: "gh release download -R gdsantana/RatoMusicBot -p install.sh -O - | bash",
};

export function InstallCommand() {
  const t = useTranslations("install");
  const [method, setMethod] = useState<keyof typeof commands>("curl");
  const [status, setStatus] = useState<"copy" | "copied" | "manual">("copy");

  async function copy() {
    try {
      await navigator.clipboard.writeText(commands[method]);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }

  return (
    <div className="min-w-0 border border-primary/30 bg-black/60">
      <div className="flex flex-wrap items-center gap-1 border-b px-2 py-1">
        {(["curl", "gh"] as const).map((key) => (
          <Button key={key} aria-pressed={method === key} size="sm" variant="ghost"
            className="font-mono text-muted-foreground aria-pressed:text-secondary"
            onClick={() => { setMethod(key); setStatus("copy"); }}>
            {key === "curl" ? "curl" : "GitHub CLI"}
          </Button>
        ))}
        <Button className="ml-auto" onClick={copy} size="sm" variant="ghost">
          {status === "copied" ? <Check /> : <Copy />}<span aria-live="polite">{t(status)}</span>
        </Button>
      </div>
      <pre className="p-4 font-mono text-sm leading-6 whitespace-pre-wrap text-secondary"><code className="select-all break-all">{commands[method]}</code></pre>
      <p className="px-4 pb-3 text-xs leading-5 text-muted-foreground">{t(method)}</p>
    </div>
  );
}
