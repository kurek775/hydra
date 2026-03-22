import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySessionToken } from "@/lib/auth";
import { COOKIE_NAME, PROTECTED_PATHS, AUTH_PATHS } from "@/lib/constants";

/* Middleware that protects authenticated routes and redirects logged-in users away from auth pages */
export async function middleware(request: NextRequest) {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  const { pathname } = request.nextUrl;

  /* Redirect unauthenticated users away from protected routes */
  if (PROTECTED_PATHS.some(p => pathname.startsWith(p))) {
    if (!session) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }

  /* Redirect authenticated users away from auth pages */
  if (AUTH_PATHS.some(p => pathname.startsWith(p))) {
    if (session) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/teams/:path*", "/login", "/register"],
};
