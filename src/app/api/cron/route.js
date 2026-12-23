import { NextResponse } from "next/server";
import { generateTweets } from "@/lib/agents";
import { cacheTweets, cleanupOldTweets } from "@/lib/cache";
import { safeEqual } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/cron
 * Vercel Cron endpoint — called daily at 6:00 AM UTC.
 * Requires CRON_SECRET, which Vercel sends as a Bearer token.
 * Generates fresh tweets and cleans up old cache files (>3 days).
 */
export async function GET(request) {
    try {
        const authHeader = request.headers.get("authorization");
        const cronSecret = process.env.CRON_SECRET;

        if (!cronSecret) {
            console.error("[CRON] CRON_SECRET is not set, so the daily run is refused");
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        if (!(await safeEqual(authHeader, `Bearer ${cronSecret}`))) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        // Cleanup old tweet files
        const deleted = await cleanupOldTweets();
        console.log(`[CRON] Cleaned up ${deleted} old tweet file(s)`);

        // Generate fresh tweets
        const tweets = await generateTweets();
        const cached = await cacheTweets(tweets);

        console.log(`[CRON] Generated ${tweets.length} tweets for ${cached.date}`);

        return NextResponse.json({
            success: true,
            data: cached,
            cleaned: deleted,
        });
    } catch (error) {
        console.error("[CRON] Failed:", error);
        return NextResponse.json(
            { success: false, error: error.message || "Cron job failed" },
            { status: error.status || 500 }
        );
    }
}
