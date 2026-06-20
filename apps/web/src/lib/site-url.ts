const DEFAULT_SITE_URL = "http://localhost:3000";

export function getSiteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  return DEFAULT_SITE_URL;
}

export function toSiteUrl(path: string): URL {
  return new URL(path, `${getSiteUrl()}/`);
}

export function getSafeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (value?.startsWith("/") && !value.startsWith("//")) {
    return value;
  }

  return fallback;
}
