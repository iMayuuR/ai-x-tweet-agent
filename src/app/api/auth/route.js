import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
    SESSION_COOKIE,
    SESSION_MAX_AGE,
    createSessionToken,
    isAuthDisabled,
    safeEqual,
} from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth
 * Validates password and sets a signed session cookie.
 */
export async function POST(request) {
    try {
        const body = await request.json();
        const { password } = body;
        const correctPassword = process.env.AUTH_PASSWORD;

        if (isAuthDisabled()) {
            // Local development with no password set: middleware allows access
            return NextResponse.json({ success: true });
        }

        if (!correctPassword) {
            console.error("[AUTH] AUTH_PASSWORD is not set, so nobody can sign in");
            return NextResponse.json(
                { success: false, error: "AUTH_PASSWORD is not set on the server" },
                { status: 503 }
            );
        }

        if (!(await safeEqual(password, correctPassword))) {
            return NextResponse.json(
                { success: false, error: "Invalid password" },
                { status: 401 }
            );
        }

        const cookieStore = await cookies();
        cookieStore.set(SESSION_COOKIE, await createSessionToken(), {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: SESSION_MAX_AGE,
            path: "/",
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json(
            { success: false, error: error.message },
            { status: 500 }
        );
    }
}

/**
 * DELETE /api/auth
 * Logs out by clearing the auth cookie.
 */
export async function DELETE() {
    const cookieStore = await cookies();
    cookieStore.delete(SESSION_COOKIE);
    return NextResponse.json({ success: true });
}
