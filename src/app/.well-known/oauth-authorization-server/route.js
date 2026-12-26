import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Tells an MCP client how to sign in (RFC 8414). */
export async function GET(request) {
    const { origin } = new URL(request.url);
    return NextResponse.json({
        issuer: origin,
        authorization_endpoint: `${origin}/api/oauth/authorize`,
        token_endpoint: `${origin}/api/oauth/token`,
        registration_endpoint: `${origin}/api/oauth/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
    });
}
