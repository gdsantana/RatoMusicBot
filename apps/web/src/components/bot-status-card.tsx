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
    danger: "border-[rgba(255,180,171,0.35)] bg-[var(--danger-soft)] text-[var(--danger)]",
    neutral: "border-[color:var(--outline-variant)] bg-[var(--surface-container-high)] text-[var(--on-surface)]",
    success: "border-[rgba(52,211,153,0.35)] bg-[var(--success-soft)] text-emerald-100 shadow-[0_0_20px_rgba(52,211,153,0.12)]",
    warning: "border-[rgba(245,158,11,0.35)] bg-[var(--warning-soft)] text-amber-100",
  }[tone];

  return (
    <aside className={`w-full rounded-[1.25rem] border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur ${toneClass}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-label text-[0.65rem] font-semibold uppercase tracking-[0.24em] opacity-70">{label}</p>
        <span className="h-2.5 w-2.5 rounded-full bg-current shadow-[0_0_16px_currentColor]" />
      </div>
      <p className="font-display mt-3 text-3xl font-extrabold tracking-tight tabular-nums">{value}</p>
      {detail ? <p className="mt-2 break-words text-pretty text-sm opacity-80">{detail}</p> : null}
    </aside>
  );
}
