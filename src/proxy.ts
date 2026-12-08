import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// A page request with no session cookie goes to the Sign-in page. This only checks that the
// cookie exists: each page and each API route checks the session itself.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) return NextResponse.redirect(new URL("/sign-in", request.url));
  return NextResponse.next();
}

export const config = {
  // Not the Sign-in page, the API routes, the OAuth metadata, or the static files.
  matcher: ["/((?!sign-in(?:/|$)|api/|\\.well-known/|_next/static|_next/image|favicon\\.ico).*)"],
};
