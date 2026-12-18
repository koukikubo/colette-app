import { type NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const origin = process.env.PUBLIC_BOOKING_ORIGIN;
  if (!origin) return NextResponse.next();

  let publicHost: string;
  try {
    publicHost = new URL(origin).host;
  } catch {
    return NextResponse.next();
  }
  if (request.headers.get("host")?.toLowerCase() !== publicHost)
    return NextResponse.next();

  const path = request.nextUrl.pathname;
  if (
    path === "/book" ||
    path === "/api/v1/public_booking" ||
    path.startsWith("/_next/static/") ||
    path === "/favicon.ico"
  ) {
    return NextResponse.next();
  }
  return new NextResponse(null, {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
}
