"use client";

import { useEffect, useState } from "react";
import type { BotHealthResponse } from "@/types/bot-api";

type StatusState =
  | { status: "loading" }
  | { status: "ready"; health: BotHealthResponse }
  | { status: "error"; message: string };

export function BotStatusCard() {
  const [state, setState] = useState<StatusState>({ status: "loading" });

  useEffect(() => {
    let ignore = false;

    async function loadHealth() {
      try {
        const response = await fetch("/api/bot/health", { cache: "no-store" });
        const data = (await response.json()) as BotHealthResponse;

        if (!ignore) {
          setState(response.ok ? { status: "ready", health: data } : { status: "error", message: data.error ?? "Bot indisponivel." });
        }
      } catch (error) {
        if (!ignore) {
          setState({ status: "error", message: error instanceof Error ? error.message : "Falha ao consultar o bot." });
        }
      }
    }

    void loadHealth();

    return () => {
      ignore = true;
    };
  }, []);

  if (state.status === "loading") {
    return <StatusShell label="Consultando" tone="neutral" value="Carregando" />;
  }

  if (state.status === "error") {
    return <StatusShell detail={state.message} label="API do bot" tone="danger" value="Offline" />;
  }

  return (
    <StatusShell
      detail={state.health.bot.user ?? "Usuario do bot ainda nao disponivel"}
      label="API do bot"
      tone={state.health.bot.ready ? "success" : "warning"}
      value={state.health.bot.ready ? "Online" : "Nao pronto"}
    />
  );
}

function StatusShell({ detail, label, tone, value }: { detail?: string; label: string; tone: "danger" | "neutral" | "success" | "warning"; value: string }) {
  const toneClass = {
    danger: "border-red-300/30 bg-red-400/10 text-red-100",
    neutral: "border-white/10 bg-white/10 text-zinc-100",
    success: "border-lime-300/30 bg-lime-300/10 text-lime-100",
    warning: "border-amber-300/30 bg-amber-300/10 text-amber-100",
  }[tone];

  return (
    <aside className={`min-w-60 rounded-3xl border p-5 ${toneClass}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.25em] opacity-70">{label}</p>
      <p className="mt-3 text-3xl font-bold">{value}</p>
      {detail ? <p className="mt-2 break-words text-sm opacity-80">{detail}</p> : null}
    </aside>
  );
}
