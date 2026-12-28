import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  TWO_FACTOR_COOKIE_NAME,
  verifyTwoFactorCookieValue,
} from "@/lib/auth/two-factor-cookie";
import type { Database } from "./database.types";
import { getSupabasePublicEnv } from "./env";

const PROTECTED_PREFIXES = ["/chat", "/admin", "/settings"];
const AUTH_ONLY_PUBLIC_ROUTES = ["/login", "/onboarding"];

function matchesPrefix(pathname: string, prefixes: string[]) {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const { url, anonKey } = getSupabasePublicEnv();

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // Always verify auth with getUser() (never trust getSession() on the server)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  if (
    !user &&
    (matchesPrefix(pathname, PROTECTED_PREFIXES) || pathname === "/verify-2fa")
  ) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    const nextTarget = `${pathname}${search}`;
    if (nextTarget !== "/chat" && pathname !== "/verify-2fa") {
      loginUrl.searchParams.set("next", nextTarget);
    }
    return NextResponse.redirect(loginUrl);
  }

  if (user) {
    const requiresFaceId2fa = user.app_metadata?.faceid_2fa === true;
    const is2faVerified =
      !requiresFaceId2fa ||
      verifyTwoFactorCookieValue(
        request.cookies.get(TWO_FACTOR_COOKIE_NAME)?.value,
        user.id,
      );

    if (requiresFaceId2fa && !is2faVerified) {
      if (
        matchesPrefix(pathname, PROTECTED_PREFIXES) ||
        matchesPrefix(pathname, AUTH_ONLY_PUBLIC_ROUTES)
      ) {
        const verifyUrl = request.nextUrl.clone();
        verifyUrl.pathname = "/verify-2fa";
        verifyUrl.search = "";
        return NextResponse.redirect(verifyUrl);
      }
      return supabaseResponse;
    }

    if (
      pathname === "/verify-2fa" ||
      matchesPrefix(pathname, AUTH_ONLY_PUBLIC_ROUTES)
    ) {
      const chatUrl = request.nextUrl.clone();
      chatUrl.pathname = "/chat";
      chatUrl.search = "";
      return NextResponse.redirect(chatUrl);
    }
  }

  return supabaseResponse;
}
