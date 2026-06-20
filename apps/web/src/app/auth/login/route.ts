import { type NextRequest, NextResponse } from "next/server";
import { isLocale, localizePath, routing } from "@/i18n/routing";
import { getSafeNextPath, getSiteUrl, toSiteUrl } from "@/lib/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const rawLocale = formData.get("locale")?.toString();
    const locale = isLocale(rawLocale) ? rawLocale : routing.defaultLocale;
    const next = getSafeNextPath(formData.get("next")?.toString());
    const supabase = await createSupabaseServerClient();
    const redirectTo = `${getSiteUrl()}/auth/callback?locale=${locale}&next=${encodeURIComponent(next)}`;

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "discord",
      options: {
        redirectTo,
        scopes: "identify email guilds",
      },
    });

    if (error) {
      return redirectToLoginError(request, locale, error.message);
    }

    if (data.url) {
      return NextResponse.redirect(new URL(data.url), 303);
    }

    return redirectToLoginError(request, locale, "Discord OAuth redirect was not created.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected login error.";

    console.error("[Discord Login Error]", message);

    return redirectToLoginError(request, routing.defaultLocale, message);
  }
}

function redirectToLoginError(_request: NextRequest, locale: "en" | "pt" | "es", message: string) {
  const loginUrl = toSiteUrl(localizePath("/login", locale));
  loginUrl.searchParams.set("error", message);

  return NextResponse.redirect(loginUrl, 303);
}
