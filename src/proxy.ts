import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, decrypt } from "@/lib/session";

// Optimistic check only (cookie, no DB). The real check is requireUser() in src/lib/dal.ts.
export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const isLogin = path === "/login";
  const session = await decrypt(req.cookies.get(SESSION_COOKIE)?.value);

  if (!isLogin && !session) {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }
  if (isLogin && session) {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg)$).*)"],
};
