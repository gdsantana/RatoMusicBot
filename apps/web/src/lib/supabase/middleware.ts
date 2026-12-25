import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { getAccess, trustRefreshedTokens } from "@/lib/auth/access";
import { getSupabaseConfig } from "./config";

export async function updateSupabaseSession(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  const { supabasePublishableKey, supabaseUrl } = getSupabaseConfig();
  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));

        response = NextResponse.next({
          request,
        });

        cookiesToSet.forEach(({ name, options, value }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  trustRefreshedTokens(supabase);
  const { data: { session } } = await supabase.auth.getSession();
  const access = session && await getAccess(session.access_token).catch((error: unknown) => {
    console.warn("[Access Check Failed]", error instanceof Error ? error.message : error);
    return null;
  });

  return {
    hasPlatformAccess: Boolean(access?.ok),
    isAuthenticated: Boolean(access && (access.ok || access.reason === "PLATFORM_ACCESS_REQUIRED")),
    response,
  };
}
