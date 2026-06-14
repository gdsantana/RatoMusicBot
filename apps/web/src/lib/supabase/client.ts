"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "./config";

export function createSupabaseBrowserClient() {
  const { supabasePublishableKey, supabaseUrl } = getSupabaseConfig();

  return createBrowserClient(supabaseUrl, supabasePublishableKey);
}
