import { NextResponse } from "next/server";
import { SESSION_COOKIE, isAuthDisabled, verifySessionToken } from "@/lib/session";

export async function middleware(request) {
    const { pathname } = request.nextUrl;

    // Allow public paths. /api/cron checks CRON_SECRET itself, /api/mcp checks its own token,
    // and the last two are how an MCP client gets that token.
    const publicPaths = ["/login", "/api/auth", "/api/cron", "/api/mcp", "/api/oauth", "/.well-known"];
    if (publicPaths.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
        return NextResponse.next();
    }

    // Allow static files, manifest, sw.js
    if (
        pathname.startsWith("/_next") ||
        pathname.startsWith("/favicon") ||
        pathname === "/manifest.json" ||
        pathname === "/sw.js" ||
        pathname.match(/\.(png|jpg|svg|ico|webp)$/)
    ) {
        return NextResponse.next();
    }

    // Check that the session cookie was signed by us and hasn't expired
    const token = request.cookies.get(SESSION_COOKIE)?.value;

    if (!isAuthDisabled() && !(await verifySessionToken(token))) {
        if (pathname.startsWith("/api/")) {
            return NextResponse.json(
                { success: false, error: "Please sign in again" },
                { status: 401 }
            );
        }

        const loginUrl = new URL("/login", request.url);
        return NextResponse.redirect(loginUrl);
    }

    return NextResponse.next();
}

export const config = {
    matcher: ["/((?!_next/static|_next/image).*)"],
};
