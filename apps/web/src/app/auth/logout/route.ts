import { type NextRequest, NextResponse } from "next/server";
import { isLocale, localizePath, routing } from "@/i18n/routing";
import { toSiteUrl } from "@/lib/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  const localeParam = request.nextUrl.searchParams.get("locale");
  const locale = isLocale(localeParam) ? localeParam : routing.defaultLocale;

  return NextResponse.redirect(toSiteUrl(localizePath("/login", locale)), 303);
}
