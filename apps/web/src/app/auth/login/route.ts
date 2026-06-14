import { type NextRequest, NextResponse } from "next/server";
import { getSafeNextPath, getSiteUrl } from "@/lib/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const next = getSafeNextPath(formData.get("next")?.toString());
    const supabase = await createSupabaseServerClient();
    const redirectTo = `${getSiteUrl()}/auth/callback?next=${encodeURIComponent(next)}`;

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "discord",
      options: {
        redirectTo,
        scopes: "identify email guilds",
      },
    });

    if (error) {
      return redirectToLoginError(request, error.message);
    }

    if (data.url) {
      return NextResponse.redirect(new URL(data.url), 303);
    }

    return redirectToLoginError(request, "Discord OAuth redirect was not created.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected login error.";

    console.error("[Discord Login Error]", message);

    return redirectToLoginError(request, message);
  }
}

function redirectToLoginError(request: NextRequest, message: string) {
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("error", message);

  return NextResponse.redirect(loginUrl, 303);
}
