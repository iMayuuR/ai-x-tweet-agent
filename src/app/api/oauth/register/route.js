import { NextResponse } from "next/server";
import { isAllowedRedirect } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/**
 * POST /api/oauth/register
 * Claude registers itself here before signing in (RFC 7591). Nothing is stored: being registered
 * gives no access, and /api/oauth/authorize checks the redirect address again.
 */
export async function POST(request) {
    const body = await request.json().catch(() => null);
    const redirectUris = body?.redirect_uris;
    if (!Array.isArray(redirectUris) || !redirectUris.length || !redirectUris.every(isAllowedRedirect)) {
        return NextResponse.json({ error: "invalid_redirect_uri" }, { status: 400 });
    }

    return NextResponse.json({
        client_id: crypto.randomUUID(),
        client_id_issued_at: Math.floor(Date.now() / 1000),
        redirect_uris: redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
    }, { status: 201 });
}
