import { NextResponse } from "next/server";
import { exchangeToken } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** POST /api/oauth/token - swaps a code or refresh token for new tokens. */
export async function POST(request) {
    const params = Object.fromEntries(new URLSearchParams(await request.text()));
    const result = await exchangeToken(params);
    return NextResponse.json(result, {
        status: result.error ? 400 : 200,
        headers: { "Cache-Control": "no-store" },
    });
}
