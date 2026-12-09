import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// A page request with no session cookie goes to the Sign-in page. This only checks that a cookie
// with the name of the session cookie exists; it does not verify the session. Thus a page that
// shows data of the user must call requireHumanActor() (src/lib/session.ts) itself; in plan 1 no
// page does, because no page shows such data (the Consent page shows the public client name).
// Each API route verifies its own credential: the MCP token or Better Auth.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) return NextResponse.redirect(new URL("/sign-in", request.url));
  return NextResponse.next();
}

export const config = {
  // Not the Sign-in page, the API routes, the OAuth metadata, or the static files. The favicon
  // (src/app/icon.svg) is a static file: the Sign-in page shows it to a browser with no session.
  matcher: ["/((?!sign-in(?:/|$)|api/|\\.well-known/|_next/static|_next/image|favicon\\.ico|icon\\.svg$).*)"],
};
