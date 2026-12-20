import "server-only";

import { createClient } from "@supabase/supabase-js";
import { loadRootEnv } from "@/lib/load-root-env.server";

export function createSupabaseAdminClient() {
  loadRootEnv();

  const supabaseUrl = process.env.RATO_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;

  if (!supabaseUrl || !supabaseSecretKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required for Supabase admin operations.");
  }

  return createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
