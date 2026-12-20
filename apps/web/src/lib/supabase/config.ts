export function getPublicSupabaseConfig() {
  const browserConfig = typeof window === "undefined" ? undefined : window.__RATO_PUBLIC_CONFIG__;
  const supabaseUrl = browserConfig?.supabaseUrl ?? process.env.RATO_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabasePublishableKey = browserConfig?.supabasePublishableKey ?? process.env.RATO_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  return { supabasePublishableKey, supabaseUrl };
}

export function getSupabaseConfig() {
  const { supabaseUrl, supabasePublishableKey } = getPublicSupabaseConfig();

  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY) are required.");
  }

  return {
    supabasePublishableKey,
    supabaseUrl,
  };
}

declare global {
  interface Window {
    __RATO_PUBLIC_CONFIG__?: { supabaseUrl?: string; supabasePublishableKey?: string };
  }
}
