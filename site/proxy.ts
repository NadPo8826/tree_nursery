import { NextResponse, type NextRequest } from "next/server";
import { isUndecodablePath } from "@/lib/slugs";

/**
 * Catalog/item URLs that can't be real pages (malformed or doubly-encoded
 * "%") get a 404 here — Next's prerender matcher would otherwise 500 on
 * them. Everything else passes straight through.
 */
export function proxy(request: NextRequest) {
  if (isUndecodablePath(request.nextUrl.pathname)) {
    return new NextResponse("לא נמצא", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/tree/:path*", "/product/:path*", "/catalog/:path*"],
};
