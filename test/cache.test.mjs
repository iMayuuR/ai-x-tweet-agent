import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// Without Redis credentials the store writes to .cache/ in the working directory.
for (const name of ["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL", "VERCEL"]) delete process.env[name];
process.chdir(await fs.mkdtemp(path.join(os.tmpdir(), "tweet-cache-")));

const { store } = await import("../src/lib/storage.js");
const cache = await import("../src/lib/cache.js");
const { getStats } = await import("../src/lib/stats.js");

const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const dateOf = (date) => date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

test("generating tweets deletes days and runs older than 7 days, and keeps stats", async () => {
    for (const age of [6, 8, 20]) {
        const generatedAt = daysAgo(age).toISOString();
        const date = dateOf(daysAgo(age));
        const tweets = [{ text: `tweet from ${age} days ago` }];
        await store.set("days", { [date]: { tweets, generatedAt } });
        await store.set("runs", { [`run_${age}`]: { id: `run_${age}`, date, generatedAt, tweets } });
    }
    await store.set("stats", { total: 5, [`day:${dateOf(daysAgo(20))}`]: 5 });

    await cache.cacheTweets([{ text: "new tweet" }]);

    assert.deepEqual(await cache.getAvailableDates(), [dateOf(new Date()), dateOf(daysAgo(6))]);
    const runs = await store.fields("runs");
    assert.equal(runs.length, 2);
    assert.ok(runs.includes("run_6"));
    const stats = await getStats(30);
    assert.equal(stats.totalPosts, 5);
    assert.equal(stats.days.reduce((total, day) => total + day.posted, 0), 5);
});

test("marking done after posting keeps the post done instead of toggling it off", async () => {
    const { date } = await cache.cacheTweets([{ text: "posted tweet" }]);
    await cache.markTweeted(date, 0, "x");
    assert.equal((await cache.markTweeted(date, 0, null, null, true)).posted, true);
    assert.equal((await cache.markTweeted(date, 0, null, null, false)).posted, false);
    assert.equal((await cache.markTweeted(date, 0)).posted, true);
});
