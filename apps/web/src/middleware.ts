import { type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing, isLocale, localizePath, stripLocalePrefix } from "./i18n/routing";
import { toSiteUrl } from "./lib/site-url";
import { updateSupabaseSession } from "./lib/supabase/middleware";

const PROTECTED_PAGE_PREFIXES = ["/dashboard"];
const handleI18nRouting = createMiddleware(routing);

export async function middleware(request: NextRequest) {
  const response = handleI18nRouting(request);
  const { pathname, search } = request.nextUrl;
  const [, maybeLocale] = pathname.split("/");
  const locale = isLocale(maybeLocale) ? maybeLocale : routing.defaultLocale;
  const pathnameWithoutLocale = stripLocalePrefix(pathname);

  const isProtectedPage = PROTECTED_PAGE_PREFIXES.some((prefix) => pathnameWithoutLocale.startsWith(prefix));

  if (isProtectedPage) {
    const { hasPlatformAccess, isAuthenticated, response: authResponse } = await updateSupabaseSession(request);

    if (!isAuthenticated) {
      const loginUrl = toSiteUrl(localizePath("/login", locale));
      loginUrl.searchParams.set("next", `${pathnameWithoutLocale}${search}`);

      return NextResponse.redirect(loginUrl);
    }

    if (!hasPlatformAccess) {
      const redirectResponse = NextResponse.redirect(toSiteUrl(localizePath("/access-denied", locale)));

      authResponse.cookies.getAll().forEach((cookie) => {
        redirectResponse.cookies.set(cookie);
      });

      return redirectResponse;
    }

    authResponse.cookies.getAll().forEach((cookie) => {
      response.cookies.set(cookie);
    });
  }

  return response;
}

export const config = {
  // Shares the in-memory access cache with the route handlers.
  runtime: "nodejs",
  matcher: ["/((?!api|auth|_next|_vercel|.*\\..*).*)"],
};
