import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getXWeightedLength, hardenTweetText, shortenAtWord, validateTweetText } from "../src/lib/tweetText.js";

// The five "PERFECT EXAMPLES" from the generation prompt.
const GOOD_TWEETS = [
    "🔥 JUST DROPPED: @OpenAI's new GPT feature lets you EDIT images with text prompts. No Photoshop. No code. Just type. Creators, this changes everything. https://openai.com/blog @OpenAI #GPT4o #AIImage RT if you are trying this first 👇",
    "🚨 BREAKING: @AnthropicAI just shipped a Claude update that reads your entire codebase before suggesting edits. Not one file — ALL of it. Devs calling it a paradigm shift. https://claude.ai @AnthropicAI #Claude #AICoding Drop a 🔥 if you saw this coming 👇",
    "⚡ This MCP server went from 0 to 3K stars in 24h. Lets Claude control your ENTIRE browser — tabs, clicks, forms, everything. AI agents that actually DO things. https://github.com/mcp-browser @anthropic #MCP #AIAgent Tag someone building with MCP 👇",
    "👀 SPOTTED: A new AI coding agent that writes production React from a single prompt. Tested on a real project — surprised even senior devs. https://example.com/agent @somehandle #AIAgent #ReactFitte Who is trying this today? 🙋",
    "🤯 NEW: Google just released a Gemini API update that cuts inference cost by 60%. Startups about to save thousands monthly. https://gemini.google.com/api @GoogleAI #Gemini #API Drop your stack if this would help 👇",
];

const SENTENCES = Array.from({ length: 9 }, (_, i) => `Sentence number ${i} explains one more useful detail.`);
const TAIL = "https://example.com/tool @tool #AITools #DevTools Worth the hype? 👇";

test("good tweets pass through unchanged and validate", () => {
    for (const tweet of GOOD_TWEETS) {
        assert.equal(hardenTweetText(tweet), tweet);
        assert.deepEqual(validateTweetText(tweet), []);
    }
});

test("short tweets, line breaks and news words are left alone", () => {
    const tweet = "Breaking news:\n\nCursor announced agents, according to its blog.\nhttps://cursor.com";
    assert.equal(hardenTweetText(tweet), tweet);
    assert.deepEqual(validateTweetText(tweet), []);
});

test("a tweet of exactly 280 is unchanged", () => {
    const link = " https://example.com";
    const tweet = `${"a".repeat(280 - 24)}${link}`;
    assert.equal(getXWeightedLength(tweet), 280);
    assert.equal(hardenTweetText(tweet), tweet);
});

test("length is counted the way X counts it", () => {
    assert.equal(getXWeightedLength("abc — d"), 7);
    assert.equal(getXWeightedLength("🔥"), 2);
    assert.equal(getXWeightedLength("👩‍💻"), 2);
    assert.equal(getXWeightedLength("See https://example.com/a/very/long/path/that/keeps/going/on."), 28);
});

test("long tweets lose whole sentences, never parts of one", () => {
    const output = hardenTweetText(`${SENTENCES.join(" ")} ${TAIL}`);
    assert.deepEqual(validateTweetText(output), []);
    assert.ok(output.startsWith(SENTENCES[0]));
    assert.match(output, /https:\/\/example\.com\/tool @tool #AITools/);

    const body = output.slice(0, output.indexOf(" https://"));
    for (const sentence of body.split(/(?<=\.) /)) assert.ok(SENTENCES.includes(sentence), sentence);
});

test("text that can't be shortened cleanly is rejected, not cut", () => {
    const tweet = `${"word ".repeat(80)}https://example.com`;
    assert.equal(hardenTweetText(tweet), tweet);
    assert.match(validateTweetText(tweet).join(), /too long/);
});

test("unusable tweets are rejected", () => {
    assert.deepEqual(validateTweetText(""), ["empty text"]);
    assert.deepEqual(validateTweetText("A tool with no link."), ["missing link"]);
    assert.deepEqual(validateTweetText("Look https://broken"), ["broken link"]);
    assert.deepEqual(validateTweetText("https://example.com does things for devs and..."), ["truncated ending"]);
});

test("foreign script is removed without touching emoji", () => {
    assert.equal(hardenTweetText("🔥 NEW: 智谱 GLM is out 👇 https://example.com"), "🔥 NEW: GLM is out 👇 https://example.com");
});

test("titles are shortened between words", () => {
    assert.equal(shortenAtWord("short title", 20), "short title");
    assert.equal(shortenAtWord("an unusually long title", 14), "an unusually…");
});

test("generateTweets returns only the model's tweets, untouched, and throws when Gemini fails", async (t) => {
    // The cache lives under the working directory, so run this in an empty one.
    const cwd = process.cwd();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tweets-"));
    process.chdir(dir);
    process.env.GEMINI_API_KEY = "test";
    t.after(() => {
        process.chdir(cwd);
        fs.rmSync(dir, { recursive: true, force: true });
    });
    t.mock.method(console, "warn", () => {});
    t.mock.method(console, "error", () => {});
    t.mock.method(console, "log", () => {});

    let modelTweets = [];
    let failWith = null;
    let news = [{ id: 1, title: "Show HN: Orbit – a new AI coding agent", time: Date.now() / 1000 - 3600 }];
    t.mock.method(globalThis, "fetch", async (url) => {
        if (String(url).endsWith("showstories.json")) return Response.json(news.map((item) => item.id));
        if (String(url).includes("firebaseio.com/v0/item/")) return Response.json(news[0]);
        if (!String(url).includes("generativelanguage")) throw new Error("offline");
        if (failWith) return new Response("{}", { status: failWith });
        const text = JSON.stringify({ tweets: modelTweets.map((tweet) => ({ text: tweet, sourceAge: "2h ago" })) });
        return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
    });
    const { generateTweets } = await import("../src/lib/gemini.js");

    modelTweets = GOOD_TWEETS;
    const tweets = (await generateTweets()).map((tweet) => tweet.text);
    assert.deepEqual(tweets, GOOD_TWEETS);

    modelTweets = [];
    await assert.rejects(generateTweets(), { name: "GeminiError", message: /none of its tweets were usable/ });

    failWith = 429;
    await assert.rejects(generateTweets(), { name: "GeminiError", status: 503, message: /quota or rate limit/ });

    failWith = null;
    modelTweets = GOOD_TWEETS;
    news = [];
    await assert.rejects(generateTweets(), { status: 503, message: /No new AI news/ });
});
