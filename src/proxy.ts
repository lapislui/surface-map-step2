import { NextResponse, type NextRequest } from "next/server";

/**
 * Every page shows client data, so the whole app sits behind a password
 * (HTTP Basic auth). Set SURFACE_PASSWORD (and optionally SURFACE_USER,
 * default "surface") in the hosting environment.
 *
 * Fails closed: a production build with no password configured refuses every
 * request rather than serving the scans to anyone. Local `npm run dev` without
 * a password stays open.
 */
export function proxy(request: NextRequest) {
  const password = process.env.SURFACE_PASSWORD;
  const user = process.env.SURFACE_USER || "surface";

  if (!password) {
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    return new NextResponse("Surface Map is locked: no SURFACE_PASSWORD is configured on this server.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    let decoded = "";
    try {
      decoded = atob(header.slice(6));
    } catch {
      decoded = "";
    }
    const i = decoded.indexOf(":");
    if (i >= 0 && safeEqual(decoded.slice(0, i), user) && safeEqual(decoded.slice(i + 1), password)) {
      return NextResponse.next();
    }
  }

  return new NextResponse("Authentication required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Surface Map", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}

/** Comparison whose time does not depend on where the strings first differ. */
function safeEqual(a: string, b: string) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
