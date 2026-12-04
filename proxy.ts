import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth.config";

const { auth } = NextAuth(authConfig);

// Paths reachable without signing in: the landing page, sign-in, report-card checks,
// Auth.js, and the cron endpoint (which checks its own secret). Everything else redirects to /login.
// This is only the first gate: every page, action and route still checks permissions itself.
const PUBLIC = [/^\/$/, /^\/login$/, /^\/verify\/[^/]+$/, /^\/api\/auth\//, /^\/api\/cron\//];

export const proxy = auth((req) => {
  const { pathname, search } = req.nextUrl;
  const isPublic = PUBLIC.some((re) => re.test(pathname));
  if (!req.auth && !isPublic) {
    const url = new URL("/login", req.nextUrl);
    if (pathname !== "/start") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  if (req.auth && pathname === "/login") {
    return NextResponse.redirect(new URL("/start", req.nextUrl));
  }
  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:png|jpg|svg|webp|ico)$).*)"],
};
