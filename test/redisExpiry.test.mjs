import test from "node:test";
import assert from "node:assert/strict";

process.env.KV_REST_API_URL = "https://redis.test";
process.env.KV_REST_API_TOKEN = "test";
const DAYS_KEY = "ai-x-tweet-agent:days";
const RETENTION_SECONDS = 7 * 24 * 60 * 60;

// Stand-in for Upstash: records every command and answers HGET with a saved day.
const commands = [];
let savedDay = null;
const answer = (command) => {
    commands.push(command);
    const name = String(command[0]).toLowerCase();
    if (name === "hget") return { result: JSON.stringify(savedDay) };
    if (name === "hkeys" || name === "hgetall") return { result: [] };
    return { result: 1 };
};
globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    return Response.json(Array.isArray(body[0]) ? body.map(answer) : answer(body));
};

const { cacheTweets, markTweeted } = await import("../src/lib/cache.js");
const expiries = () => commands.filter(([name]) => String(name).toLowerCase() === "hexpireat");

test("Redis gets a 7-day expiry for the day and the run", async () => {
    commands.length = 0;
    const { generatedAt } = await cacheTweets([{ text: "hello" }]);
    const expected = Math.ceil(new Date(generatedAt).getTime() / 1000 + RETENTION_SECONDS);
    assert.deepEqual(expiries().map((command) => command[2]), [expected, expected]);
});

test("marking a tweet keeps the original expiry", async () => {
    commands.length = 0;
    savedDay = { tweets: [{ text: "hello" }], generatedAt: "2026-01-01T00:00:00.000Z" };
    await markTweeted("2026-01-01", 0);
    const [command] = expiries();
    assert.equal(command[1], DAYS_KEY);
    assert.equal(command[2], Date.parse("2026-01-08T00:00:00.000Z") / 1000);
});
