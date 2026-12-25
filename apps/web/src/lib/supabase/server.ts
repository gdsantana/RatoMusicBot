import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { trustRefreshedTokens } from "@/lib/auth/access";
import { loadRootEnv } from "@/lib/load-root-env.server";
import { getSupabaseConfig } from "./config";

export async function createSupabaseServerClient() {
  loadRootEnv();

  const cookieStore = await cookies();
  const { supabasePublishableKey, supabaseUrl } = getSupabaseConfig();

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, options, value }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot set cookies; middleware refreshes the session.
        }
      },
    },
  });
  trustRefreshedTokens(supabase);

  return supabase;
}
