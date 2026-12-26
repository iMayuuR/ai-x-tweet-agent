import { NextResponse } from "next/server";
import { MCP_PATH } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** Tells an MCP client who issues tokens for /api/mcp (RFC 9728). */
export async function GET(request) {
    const { origin } = new URL(request.url);
    return NextResponse.json({
        resource: `${origin}${MCP_PATH}`,
        authorization_servers: [origin],
        bearer_methods_supported: ["header"],
    });
}
