"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { BotHealthResponse } from "@/types/bot-api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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
    danger: "border-destructive/50 bg-destructive/10 text-destructive-foreground",
    neutral: "text-foreground",
    success: "border-success/50 bg-success/10 text-success",
    warning: "border-warning/50 bg-warning/10 text-warning",
  }[tone];

  const compactToneClass = {
    danger: "text-destructive-foreground",
    neutral: "text-secondary",
    success: "text-success",
    warning: "text-warning",
  }[tone];

  if (variant === "compact") {
    const compactLabel = label.replaceAll("[", "").replaceAll("]", "").trim();

    return (
      <aside aria-label={`${compactLabel} ${value}`} aria-live="polite" className="flex min-h-8 items-center gap-2" role="status">
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full bg-current ${compactToneClass}`} />
        <span className="min-w-0 truncate font-mono text-xs font-medium tabular-nums">
          <span className="opacity-70">{compactLabel}</span> <span className={compactToneClass}>{value}</span>
        </span>
      </aside>
    );
  }

  if (variant === "inline") {
    return (
      <aside className={`min-h-[52px] rounded-lg border px-3 py-2 ${toneClass}`}>
        <div className="flex h-full min-h-9 items-center gap-2">
          <span className="size-2 shrink-0 rounded-full bg-current" />
          <div className="min-w-0">
            <p className="text-xs opacity-75">{label}</p>
            <p className="mt-1 truncate font-mono text-xs font-medium tabular-nums">{value}</p>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <Card className={`w-full ${toneClass}`}>
      <CardHeader>
        <div className="flex items-center justify-between gap-3"><CardDescription>{label}</CardDescription><span className="size-2.5 rounded-full bg-current" /></div>
        <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
      </CardHeader>
      {detail ? <CardContent className="break-words text-pretty text-sm opacity-80">{detail}</CardContent> : null}
    </Card>
  );
}
