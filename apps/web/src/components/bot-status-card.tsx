"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { BotHealthResponse } from "@/types/bot-api";

type StatusState =
  | { status: "loading" }
  | { status: "ready"; health: BotHealthResponse }
  | { status: "error"; message: string };

type BotStatusCardProps = {
  variant?: "card" | "compact" | "inline";
};

export function BotStatusCard({ variant = "card" }: BotStatusCardProps) {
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
    return <StatusShell label={t("checking")} tone="neutral" value="LOADING" variant={variant} />;
  }

  if (state.status === "error") {
    return <StatusShell detail={state.message} label={t("botApi")} tone="danger" value="OFFLINE" variant={variant} />;
  }

  return (
    <StatusShell
      detail={state.health.bot.user ?? t("userUnavailable")}
      label={t("botApi")}
      tone={state.health.bot.ready ? "success" : "warning"}
      value={state.health.bot.ready ? "ONLINE" : "NOT_READY"}
      variant={variant}
    />
  );
}

function StatusShell({
  detail,
  label,
  tone,
  value,
  variant,
}: {
  detail?: string;
  label: string;
  tone: "danger" | "neutral" | "success" | "warning";
  value: string;
  variant: "card" | "compact" | "inline";
}) {
  const toneClass = {
    danger: "border-[rgba(255,180,171,0.55)] bg-[var(--danger-soft)] text-[var(--danger)] shadow-[0_0_14px_rgba(255,180,171,0.16)]",
    neutral: "border-[var(--outline-variant)] bg-[var(--surface-container-high)] text-[var(--on-surface)]",
    success: "border-[rgba(52,211,153,0.55)] bg-[var(--success-soft)] text-emerald-100 shadow-[0_0_16px_rgba(52,211,153,0.16)]",
    warning: "border-[rgba(245,158,11,0.55)] bg-[var(--warning-soft)] text-amber-100 shadow-[0_0_14px_rgba(245,158,11,0.14)]",
  }[tone];

  const compactToneClass = {
    danger: "text-[var(--danger)]",
    neutral: "text-[var(--secondary-container)]",
    success: "text-[var(--success)]",
    warning: "text-[var(--warning)]",
  }[tone];

  if (variant === "compact") {
    const compactLabel = label.replaceAll("[", "").replaceAll("]", "").trim();

    return (
      <aside aria-label={`${compactLabel} ${value}`} aria-live="polite" className="flex min-h-8 items-center gap-2" role="status">
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full bg-current shadow-[0_0_12px_currentColor] ${compactToneClass}`} />
        <span className="font-label min-w-0 truncate text-[0.64rem] font-bold uppercase leading-none tracking-[0.13em] text-[var(--on-surface)] tabular-nums">
          <span className="opacity-70">{compactLabel}</span> <span className={compactToneClass}>{value}</span>
        </span>
      </aside>
    );
  }

  if (variant === "inline") {
    return (
      <aside className={`min-h-[52px] border px-3 py-2 ${toneClass}`}>
        <div className="flex h-full min-h-9 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-current shadow-[0_0_14px_currentColor]" />
          <div className="min-w-0">
            <p className="font-label text-[0.62rem] font-semibold uppercase leading-none tracking-[0.18em] opacity-75">{label}</p>
            <p className="font-label mt-1 truncate text-xs font-bold uppercase leading-none tracking-[0.14em] tabular-nums">{value}</p>
          </div>
        </div>
      </aside>
    );
  }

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
