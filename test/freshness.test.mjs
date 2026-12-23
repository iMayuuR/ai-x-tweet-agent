import test from "node:test";
import assert from "node:assert/strict";
import {
    fetchFresh, findStoryForTweet, mergeSameStory, normalizeUrl, parseFeedDate, removeUsedStories, selectFreshItems,
} from "../src/lib/freshness.js";

const NOW = 1_800_000_000;
const story = (title, hoursAgo, extra = {}) => ({
    title, url: `https://example.com/${encodeURIComponent(title)}`, source: "A", timestamp: NOW - hoursAgo * 3600, ...extra,
});
const NAMES = ["alpha", "bravo", "cedar", "delta", "ember", "fjord", "grove", "harbor", "indigo", "juniper"];
const many = (count, hoursAgo) =>
    Array.from({ length: count }, (_, i) => story(`${NAMES[i]}kit ${NAMES[i]}flow ${NAMES[i]}bench`, hoursAgo));

test("undated, invalid and future items never count as fresh", () => {
    assert.equal(parseFeedDate(""), 0);
    assert.equal(parseFeedDate("not a date"), 0);
    assert.equal(parseFeedDate("<![CDATA[Wed, 23 Dec 2026 06:00:00 GMT]]>"), Date.UTC(2026, 11, 23, 6) / 1000);
    const items = [story("undated story here", 0, { timestamp: 0 }), story("future story here", -30)];
    assert.deepEqual(selectFreshItems(items, { now: NOW }), []);
});

test("uses only the last 24h when there is enough, and never goes past 48h", () => {
    const today = many(5, 3);
    const yesterday = story("yesterday agent framework", 30);
    const lastWeek = story("last week model news", 160);
    const items = [...today, yesterday, lastWeek];
    assert.equal(selectFreshItems(items, { now: NOW, minItems: 5 }).length, 5);
    const widened = selectFreshItems(items, { now: NOW, minItems: 6 });
    assert.equal(widened.length, 6);
    assert.ok(!widened.some((item) => item.title === lastWeek.title));
});

test("trending repos come first in their own order, capped, and may be older", () => {
    const repos = many(10, 96).map((item) => ({ ...item, trending: true }));
    const picked = selectFreshItems([story("today coding agent news", 1), ...repos], {
        now: NOW, isRelevant: (item) => !item.trending,
    });
    assert.equal(picked.length, 9);
    assert.deepEqual(picked.slice(0, 8).map((item) => item.title), repos.slice(0, 8).map((item) => item.title));
});

test("drops stories an earlier tweet covered, by link or title", () => {
    const items = [
        story("Acme ships Orbit database", 2, { url: "https://www.acme.dev/orbit/?utm_source=rss" }),
        story("Skydive agent framework goes open source", 2),
        story("Mistral Large 4 model available", 2),
    ];
    const used = [
        "Try it https://acme.dev/orbit. #AI",
        "🔥 JUST DROPPED: the Skydive agent framework goes fully open source today! https://other.com/x #AI",
        "Mistral Large 3 model available to everyone https://mistral.ai/news #AI",
    ];
    assert.deepEqual(removeUsedStories(items, used).map((item) => item.title), ["Mistral Large 4 model available"]);
});

test("merges one story from several sources and ranks it higher", () => {
    const items = [
        story("Some unrelated coding assistant", 1),
        story("OpenAI open sources Skydive agent", 1),
        story("OpenAI open sources its Skydive agent framework", 2, { source: "B" }),
    ];
    assert.equal(mergeSameStory(items).length, 2);
    const [first] = selectFreshItems(items, { now: NOW });
    assert.match(first.title, /Skydive/);
    assert.equal(first.coverage, 2);
});

test("keeps different versions apart", () => {
    assert.equal(mergeSameStory([story("Claude Opus 5.6 model available", 1), story("Claude Opus 5.7 model available", 1)]).length, 2);
});

test("keeps query strings that identify the page", () => {
    assert.notEqual(normalizeUrl("https://news.ycombinator.com/item?id=1"), normalizeUrl("https://news.ycombinator.com/item?id=2"));
});

test("finds the story behind a tweet", () => {
    const items = [story("Acme ships Orbit database", 5, { url: "https://acme.dev/orbit" })];
    assert.equal(findStoryForTweet("NEW: fast https://acme.dev/orbit/ #AI", items), items[0]);
    assert.equal(findStoryForTweet("NEW: other thing https://x.dev #AI", items), null);
});

test("fetchFresh bypasses the Next.js cache", async (t) => {
    const mock = t.mock.method(globalThis, "fetch", async () => new Response("ok"));
    await fetchFresh("https://example.com", { headers: { A: "b" } });
    const options = mock.mock.calls[0].arguments[1];
    assert.equal(options.cache, "no-store");
    assert.ok(options.signal instanceof AbortSignal);
    assert.deepEqual(options.headers, { A: "b" });
});
