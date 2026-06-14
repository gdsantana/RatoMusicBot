import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { loadRootEnv } from "@/lib/load-root-env.server";
import { getSupabaseConfig } from "./config";

export async function createSupabaseServerClient() {
  loadRootEnv();

  const cookieStore = await cookies();
  const { supabasePublishableKey, supabaseUrl } = getSupabaseConfig();

  return createServerClient(supabaseUrl, supabasePublishableKey, {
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
}
