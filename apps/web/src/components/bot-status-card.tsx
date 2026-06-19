"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { BotHealthResponse } from "@/types/bot-api";

type StatusState =
  | { status: "loading" }
  | { status: "ready"; health: BotHealthResponse }
  | { status: "error"; message: string };

export function BotStatusCard() {
  const t = useTranslations("status");
  const [state, setState] = useState<StatusState>({ status: "loading" });

  useEffect(() => {
    let ignore = false;

    async function loadHealth() {
      try {
        const response = await fetch("/api/bot/health", { cache: "no-store" });
        const data = (await response.json()) as BotHealthResponse;

        if (!ignore) {
          setState(response.ok ? { status: "ready", health: data } : { status: "error", message: data.error ?? t("botUnavailable") });
        }
      } catch (error) {
        if (!ignore) {
          setState({ status: "error", message: error instanceof Error ? error.message : t("fetchFailed") });
        }
      }
    }

    void loadHealth();

    return () => {
      ignore = true;
    };
  }, [t]);

  if (state.status === "loading") {
    return <StatusShell label={t("checking")} tone="neutral" value="LOADING" />;
  }

  if (state.status === "error") {
    return <StatusShell detail={state.message} label={t("botApi")} tone="danger" value="OFFLINE" />;
  }

  return (
    <StatusShell
      detail={state.health.bot.user ?? t("userUnavailable")}
      label={t("botApi")}
      tone={state.health.bot.ready ? "success" : "warning"}
      value={state.health.bot.ready ? "ONLINE" : "NOT_READY"}
    />
  );
}

function StatusShell({ detail, label, tone, value }: { detail?: string; label: string; tone: "danger" | "neutral" | "success" | "warning"; value: string }) {
  const toneClass = {
    danger: "border-[rgba(255,180,171,0.55)] bg-[var(--danger-soft)] text-[var(--danger)] shadow-[0_0_14px_rgba(255,180,171,0.16)]",
    neutral: "border-[var(--outline-variant)] bg-[var(--surface-container-high)] text-[var(--on-surface)]",
    success: "border-[rgba(52,211,153,0.55)] bg-[var(--success-soft)] text-emerald-100 shadow-[0_0_16px_rgba(52,211,153,0.16)]",
    warning: "border-[rgba(245,158,11,0.55)] bg-[var(--warning-soft)] text-amber-100 shadow-[0_0_14px_rgba(245,158,11,0.14)]",
  }[tone];

  return (
    <aside className={`crt-panel w-full border p-4 ${toneClass}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="font-label text-[0.65rem] font-semibold uppercase tracking-[0.2em] opacity-80">{label}</p>
        <span className="h-2.5 w-2.5 rounded-full bg-current shadow-[0_0_16px_currentColor]" />
      </div>
      <p className="font-display mt-3 text-2xl font-extrabold uppercase tracking-[-0.03em] tabular-nums">{value}</p>
      {detail ? <p className="mt-2 break-words text-pretty text-sm opacity-80">{detail}</p> : null}
    </aside>
  );
}
