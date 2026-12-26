import { NextResponse, after } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp";
import { METADATA_PATH, MCP_PATH, isValidAccessToken } from "@/lib/oauth";
import { isAuthDisabled } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 180; // For generate_posts, like /api/generate

/**
 * POST /api/mcp
 * The remote MCP server. Needs an access token from /api/oauth. The 401 tells the client where
 * to get one. Each request stands alone, since Vercel may run every one on another machine.
 */
export async function POST(request) {
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!isAuthDisabled() && !(await isValidAccessToken(token))) {
        const metadata = `${new URL(request.url).origin}${METADATA_PATH}${MCP_PATH}`;
        return NextResponse.json(
            { error: "Please sign in" },
            { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${metadata}"` } }
        );
    }

    const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
    });
    await createMcpServer({ keepAlive: (promise) => after(promise) }).connect(transport);
    return transport.handleRequest(request);
}
