import { localeFromPath } from "@/i18n/messages";
import { NextResponse, type NextRequest } from "next/server";

// The root layout sits above [locale] and cannot read its route parameters.
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-silentdiff-locale", localeFromPath(request.nextUrl.pathname));
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: ["/fr/:path*", "/en/:path*"] };
