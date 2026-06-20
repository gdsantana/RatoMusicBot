import { type NextRequest, NextResponse } from "next/server";
import { isLocale, localizePath, routing } from "@/i18n/routing";
import { syncDiscordGuildMemberships } from "@/lib/auth/sync-discord-guilds";
import { getSafeNextPath } from "@/lib/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const localeParam = requestUrl.searchParams.get("locale");
  const locale = isLocale(localeParam) ? localeParam : routing.defaultLocale;
  const next = getSafeNextPath(requestUrl.searchParams.get("next"));

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      if (data.session?.provider_token && data.user) {
        await syncDiscordGuildMemberships({
          providerToken: data.session.provider_token,
          userId: data.user.id,
        }).catch((syncError: unknown) => {
          console.warn("[Discord Guild Sync Failed]", syncError instanceof Error ? syncError.message : syncError);
        });
      }

      return NextResponse.redirect(new URL(localizePath(next, locale), request.url));
    }
  }

  const loginUrl = new URL(localizePath("/login", locale), request.url);
  loginUrl.searchParams.set("error", "Unable to authenticate with Discord.");

  return NextResponse.redirect(loginUrl);
}
