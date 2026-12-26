import { getDateDaysAgo, getTodayDate } from "./dates.js";
import { recordPost } from "./stats.js";
import { store } from "./storage.js";

const DAYS = "days"; // date -> { tweets, generatedAt }
const RUNS = "runs"; // run id -> run snapshot
const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_DAYS = 7; // Tweets and saved runs are deleted after this. Stats are kept.
const RETENTION_MS = RETENTION_DAYS * DAY_MS;
const MAX_RUNS = 100;

function getExpiry(generatedAt) {
    const stamp = new Date(generatedAt || 0).getTime();
    return (stamp > 0 ? stamp : Date.now()) + RETENTION_MS;
}

function normalizeTweet(tweet) {
    if (typeof tweet === "string") {
        return {
            text: tweet,
            sourceAge: "1h ago",
            posted: false,
            postedTo: [],
        };
    }

    return {
        text: tweet?.text || "", // The post for X
        threadsText: tweet?.threadsText || null,
        sourceAge: tweet?.sourceAge || "1h ago",
        posted: Boolean(tweet?.posted),
        postedTo: Array.isArray(tweet?.postedTo) ? tweet.postedTo : [],
        imageUrl: tweet?.imageUrl || null,
        style: tweet?.style || null, // Format of each post, so that later batches use other ones
        card: tweet?.card || null, // Facts for the drawn card, used when the link has no image
    };
}

function normalizeTweets(tweets = []) {
    if (!Array.isArray(tweets)) return [];
    return tweets.map((tweet) => normalizeTweet(tweet));
}

function buildRunMeta(run) {
    const generatedAt = run.generatedAt || new Date().toISOString();
    return {
        id: run.id,
        date: run.date,
        generatedAt,
        count: Array.isArray(run.tweets) ? run.tweets.length : 0,
    };
}

function pruneRuns(runs = []) {
    const now = Date.now();
    return runs.filter((run) => {
        const stamp = new Date(run.generatedAt || 0).getTime();
        return Number.isFinite(stamp) && now - stamp <= RETENTION_MS;
    });
}

// Newest first
async function readRuns() {
    const runs = pruneRuns(Object.values(await store.getAll(RUNS)));
    return runs.sort((a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime());
}

async function removeOldRuns() {
    const keep = new Set((await readRuns()).slice(0, MAX_RUNS).map((run) => run.id));
    const ids = await store.fields(RUNS);
    await store.remove(RUNS, ids.filter((id) => !keep.has(id)));
}

export async function saveTweetRunSnapshot({ date, tweets, generatedAt }) {
    const snapshot = {
        id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        date: date || getTodayDate(),
        generatedAt: generatedAt || new Date().toISOString(),
        tweets: normalizeTweets(tweets),
    };

    await store.set(RUNS, { [snapshot.id]: snapshot }, getExpiry(snapshot.generatedAt));
    return snapshot;
}

export async function getTweetRunSnapshots() {
    const runs = await readRuns();
    return runs.map((run) => buildRunMeta(run));
}

export async function getTweetRunSnapshotById(id) {
    if (!id) return null;
    const hit = await store.get(RUNS, id);
    if (!hit || pruneRuns([hit]).length === 0) return null;
    return {
        ...buildRunMeta(hit),
        tweets: normalizeTweets(hit.tweets),
    };
}

export async function getRecentRunTweets(hours = 24, limit = 180) {
    const cutoff = Date.now() - Math.max(1, hours) * 60 * 60 * 1000;
    const runs = await readRuns();
    const seen = new Set();
    const texts = [];

    for (const run of runs) {
        const stamp = new Date(run?.generatedAt || 0).getTime();
        if (!Number.isFinite(stamp) || stamp < cutoff) continue;

        const tweets = normalizeTweets(run?.tweets || []);
        for (const tweet of tweets) {
            const text = (tweet?.text || "").trim();
            if (!text) continue;
            const key = text.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            texts.push(text);
            if (texts.length >= limit) return texts;
        }
    }

    return texts;
}

/** Posts of the saved runs, newest first, with both texts and their formats. */
export async function getRecentPosts(limit = 60) {
    return (await readRuns()).flatMap((run) => normalizeTweets(run.tweets)).slice(0, limit);
}

/**
 * Every saved post, newest first and without repeats. A post is stored in its day and in its
 * run, and is marked as posted in only one of them, so the marks of both are combined.
 */
export async function getAllPosts() {
    const [runs, days] = await Promise.all([readRuns(), store.getAll(DAYS)]);
    const dayBatches = pruneRuns(Object.entries(days).map(([date, day]) => ({ ...day, date })));

    const posts = new Map();
    for (const batch of [...runs, ...dayBatches]) {
        for (const tweet of normalizeTweets(batch.tweets)) {
            const known = posts.get(tweet.text);
            if (known) {
                known.posted ||= tweet.posted;
                known.postedTo = [...new Set([...known.postedTo, ...tweet.postedTo])];
            } else if (tweet.text) {
                posts.set(tweet.text, { ...tweet, date: batch.date, generatedAt: batch.generatedAt });
            }
        }
    }
    return [...posts.values()].sort((a, b) => new Date(b.generatedAt) - new Date(a.generatedAt));
}

export async function cacheTweets(tweets) {
    const today = getTodayDate();
    const generatedAt = new Date().toISOString();
    const initialized = normalizeTweets(tweets);

    await store.set(DAYS, { [today]: { tweets: initialized, generatedAt } }, getExpiry(generatedAt));
    await saveTweetRunSnapshot({
        date: today,
        tweets: initialized,
        generatedAt,
    });
    await cleanupOldTweets();

    return { date: today, tweets: initialized, generatedAt };
}

export async function getCachedTweets(dateStr) {
    const targetDate = dateStr || getTodayDate();
    const day = await store.get(DAYS, targetDate);
    if (!day) return null;

    return {
        date: targetDate,
        tweets: normalizeTweets(day.tweets),
        generatedAt: day.generatedAt || null,
    };
}

export async function getLastDaysTweets(days = 3) {
    try {
        const dates = (await getAvailableDates()).slice(0, days);
        const recentDays = await Promise.all(dates.map((date) => store.get(DAYS, date)));
        return recentDays
            .flatMap((day) => normalizeTweets(day?.tweets))
            .map((tweet) => tweet.text)
            .filter(Boolean);
    } catch (error) {
        console.warn("Cache read error:", error);
        return [];
    }
}

/**
 * Mark a tweet as posted. With a platform, the first post to that platform is
 * also counted in the stats. Without one, the posted mark is toggled.
 * With a runId, the tweet is taken from that saved run instead of the day.
 */
export async function markTweeted(dateStr, index, platform = null, runId = null) {
    if (!dateStr || typeof index !== "number") {
        return { ok: false, error: "Missing date or index" };
    }

    const [group, field] = runId ? [RUNS, runId] : [DAYS, dateStr];
    try {
        const entry = await store.get(group, field);
        const tweets = normalizeTweets(entry?.tweets);
        const tweet = tweets[index];
        if (!tweet) {
            return { ok: false, error: "Tweet index not found" };
        }

        const isNewPost = Boolean(platform) && !tweet.postedTo.includes(platform);
        if (platform) {
            if (isNewPost) tweet.postedTo.push(platform);
            tweet.posted = true;
        } else {
            // Legacy toggle behavior (for manual mark button)
            tweet.posted = !tweet.posted;
        }

        await store.set(group, { [field]: { ...entry, tweets } }, getExpiry(entry.generatedAt));
        if (isNewPost) await recordPost(platform);

        return { ok: true, posted: tweet.posted, postedTo: tweet.postedTo };
    } catch (error) {
        console.error("Mark tweeted error:", error);
        return { ok: false, error: "Failed to update tweet status" };
    }
}

// Newest first
export async function getAvailableDates() {
    return (await store.fields(DAYS)).sort().reverse();
}

/**
 * Delete tweets and runs past the retention period. Redis also expires them by
 * itself; this covers the file store and entries saved without an expiry.
 */
export async function cleanupOldTweets(keepDays = RETENTION_DAYS) {
    try {
        const cutoff = getDateDaysAgo(keepDays);
        const oldDates = (await store.fields(DAYS)).filter((date) => date < cutoff);
        await store.remove(DAYS, oldDates);
        await removeOldRuns();
        return oldDates.length;
    } catch (error) {
        console.warn("Cleanup error:", error);
        return 0;
    }
}
