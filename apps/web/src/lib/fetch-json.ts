import type { BotApiErrorResponse } from "@/types/bot-api";

export class ApiError extends Error {
  constructor(message: string, readonly code: string | null, readonly status: number) {
    super(message);
  }
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  const data = (await response.json().catch(() => null)) as T | BotApiErrorResponse | null;

  if (!response.ok || !data || (typeof data === "object" && "ok" in data && data.ok === false)) {
    throw toApiError(data as BotApiErrorResponse | null, response.status);
  }

  return data as T;
}

export function toApiError(data: BotApiErrorResponse | null, status: number): ApiError {
  const message = data?.message ?? data?.error?.message ?? data?.error?.code ?? `Bot API returned HTTP ${status}`;
  return new ApiError(message, data?.error?.code ?? null, status);
}
