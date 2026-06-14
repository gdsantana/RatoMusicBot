import { type NextRequest, NextResponse } from "next/server";
import { updateSupabaseSession } from "./lib/supabase/middleware";

const PROTECTED_PAGE_PREFIXES = ["/dashboard"];

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isProtectedPage = PROTECTED_PAGE_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (isProtectedPage) {
    const { user } = await updateSupabaseSession(request);

    if (!user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", `${pathname}${search}`);

      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
