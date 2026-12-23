import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

for (const name of Object.keys(process.env)) {
    if (/^(LLM_|GEMINI_|FASTROUTER_|CUSTOM_LLM_|KV_|UPSTASH_|GITHUB_TOKEN)/.test(name)) delete process.env[name];
}
// The file store writes to the working directory.
const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agents-"));
process.chdir(dir);
test.after(() => fs.rm(dir, { recursive: true, force: true }));

const { generateTweets } = await import("../src/lib/agents.js");
const { getLLMStatus } = await import("../src/lib/llm.js");
const { describeRepo, getRepoName, verifyStories } = await import("../src/lib/verify.js");

const HOUR = 3600000;
const NAMES = ["alphakit", "bravoflow", "cedarbench"];
// Different enough that they don't count as one story
const DESCRIPTIONS = ["AI agent that sorts messy folders", "Turns invoices into spreadsheets with a local LLM", "MCP server for reading calendars offline"];
const REPOS = NAMES.map((name, index) => ({
    name,
    full_name: `Acme/${name}`,
    html_url: `https://github.com/Acme/${name}`,
    description: DESCRIPTIONS[index],
    stargazers_count: 900 - index * 100,
    forks_count: 90,
    size: 5000,
    created_at: new Date(Date.now() - 48 * HOUR).toISOString(),
    pushed_at: new Date(Date.now() - HOUR).toISOString(),
    license: { spdx_id: "MIT" },
}));

const X = (name) => `${name} sorts messy folders with an AI agent.\nIt runs on your own laptop.`;
const THREADS = (name) => `${name} is for everyone with a messy laptop.\n\nAn AI agent sorts the folders for you, and it all runs on your own machine.`;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Fake web. `answers[agent](prompt)` gives each agent's JSON, and Gemini answers with `geminiStatus`. */
function mockWeb(t, answers, { geminiStatus = 200 } = {}) {
    const prompts = {};
    const answer = (prompt) => {
        const agent = prompt.startsWith("You choose") ? "curator"
            : prompt.startsWith("You write") ? "writer"
                : prompt.startsWith("You are the reviewer") ? "reviewer" : "rework";
        (prompts[agent] ||= []).push(prompt);
        const result = answers[agent](prompt, prompts[agent].length);
        return result && JSON.stringify(result);
    };
    t.mock.method(console, "warn", () => {});
    t.mock.method(console, "error", () => {});
    t.mock.method(console, "log", () => {});
    t.mock.method(globalThis, "fetch", async (input, options = {}) => {
        const url = String(input);
        if (url.includes("generativelanguage")) {
            if (geminiStatus !== 200) return json({ error: "quota" }, geminiStatus);
            const text = answer(JSON.parse(options.body).contents[0].parts[0].text);
            return json({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } });
        }
        if (url.includes("fastrouter")) {
            const text = answer(JSON.parse(options.body).messages[0].content);
            return json({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 20, completion_tokens: 7 } });
        }
        if (url.includes("api.github.com/search")) return json({ items: REPOS });
        if (url.startsWith("https://github.com/Acme/")) return new Response("<html></html>", { headers: { "content-type": "text/html" } });
        if (url.includes("hn.algolia.com") && url.includes("restrictSearchableAttributes")) {
            return json({ hits: [{ url: "https://github.com/acme/alphakit/releases", points: 150, num_comments: 40 }] });
        }
        return new Response("", { status: 503 });
    });
    return prompts;
}

const idOf = (prompt, name) => Number(prompt.match(new RegExp(`"id":(\\d+),"title":"${name}`))[1]);
const allIds = (prompt) => NAMES.map((name) => ({ id: idOf(prompt, name), name }));
const curator = (prompt) => ({ picks: allIds(prompt).map(({ id }) => ({ id })) });
const writer = (prompt) => ({ posts: allIds(prompt).map(({ id, name }) => ({ id, x: X(name), threads: THREADS(name), hashtags: [] })) });
const allOk = (prompt) => ({ reviews: allIds(prompt).map(({ id }) => ({ id, verdict: "ok" })) });

async function run() {
    const calls = [];
    let report;
    const tweets = await generateTweets({ onCall: (call) => calls.push(call), onReview: (value) => { report = value; } });
    return { tweets, report, calls };
}

function setKeys(t) {
    process.env.GEMINI_API_KEY = "g";
    process.env.FASTROUTER_API_KEY = "f";
    t.after(() => { delete process.env.GEMINI_API_KEY; delete process.env.FASTROUTER_API_KEY; });
}

test("the rework agent fixes and drops what the reviewer flagged, using live numbers", async (t) => {
    setKeys(t);
    const prompts = mockWeb(t, {
        curator,
        writer,
        reviewer: (prompt) => ({
            reviews: [
                { id: idOf(prompt, "alphakit"), verdict: "ok" },
                { id: idOf(prompt, "bravoflow"), verdict: "fix", reason: "x: weak first line" },
                { id: idOf(prompt, "cedarbench"), verdict: "reject", reason: "No clear use" },
            ],
        }),
        rework: (prompt) => ({
            posts: [{ id: idOf(prompt, "bravoflow"), x: "bravoflow ends the messy folder problem.\nAn AI agent sorts it on your laptop." }],
            drops: [{ id: idOf(prompt, "cedarbench"), reason: "Junk" }],
        }),
    });
    const { tweets, report, calls } = await run();

    assert.match(prompts.reviewer[0], /"stars":900,"averageStarsPerDay":450/);
    assert.match(prompts.reviewer[0], /"hackerNews":{"posts":1,"points":150,"comments":40}/);
    const text = tweets.map((tweet) => tweet.text).join("\n");
    assert.match(text, /alphakit sorts/);
    assert.match(text, /bravoflow ends/);
    assert.doesNotMatch(text, /cedarbench/);
    assert.equal(report.checked, 3);
    assert.deepEqual(report.dropped.map(({ reason }) => reason), ["Junk"]);

    const used = Object.fromEntries(calls.map((call) => [call.agent, call.provider]));
    assert.deepEqual(used, { curator: "FastRouter", writer: "Google Gemini", reviewer: "FastRouter", rework: "Google Gemini" });
    assert.ok(calls.every((call) => call.ok && call.inputTokens > 0));
});

test("FastRouter takes over the same roles when the Gemini quota is used up", async (t) => {
    setKeys(t);
    mockWeb(t, { curator, writer, reviewer: allOk, rework: () => ({ posts: [], drops: [] }) }, { geminiStatus: 429 });
    const { tweets, calls } = await run();
    assert.equal(tweets.length, 3);
    assert.deepEqual(
        calls.filter((call) => call.agent === "writer").map((call) => [call.provider, call.ok]),
        [["Google Gemini", false], ["FastRouter", true]]
    );
});

test("without a review, the rework agent checks every draft", async (t) => {
    setKeys(t);
    const prompts = mockWeb(t, { curator, writer, reviewer: () => null, rework: () => ({ posts: [], drops: [] }) });
    const { tweets, report } = await run();
    assert.equal(prompts.rework[0].match(/^NOT REVIEWED$/gm).length, 3);
    assert.equal(tweets.length, 3);
    assert.equal(report.checked, 0);
});

test("when nobody can rework them, flagged drafts are not published", async (t) => {
    setKeys(t);
    mockWeb(t, {
        curator,
        writer,
        reviewer: (prompt) => ({ reviews: allIds(prompt).map(({ id, name }) => ({ id, verdict: name === "alphakit" ? "ok" : "fix", reason: "x: wrong claim" })) }),
        rework: () => null,
    });
    const { tweets, report } = await run();
    assert.ok(tweets.length >= 1 && tweets.every((tweet) => /alphakit/.test(tweet.text)));
    assert.equal(report.dropped.length, 2);
});

test("a rework that breaks a hard rule gets a second try", async (t) => {
    setKeys(t);
    const prompts = mockWeb(t, {
        curator,
        writer,
        reviewer: (prompt) => ({ reviews: allIds(prompt).map(({ id, name }) => ({ id, verdict: name === "alphakit" ? "fix" : "ok" })) }),
        rework: (prompt, attempt) => ({
            posts: [{ id: idOf(prompt, "alphakit"), x: attempt === 1 ? `${X("alphakit")}\nIt saves 87% of your day.` : "alphakit tidies every folder with an AI agent.\nIt runs on your laptop." }],
            drops: [],
        }),
    });
    const { tweets } = await run();
    assert.equal(prompts.rework.length, 2);
    assert.match(prompts.rework[1], /numbers not in the story: 87/);
    assert.ok(tweets.some((tweet) => /alphakit tidies/.test(tweet.text)));
});

test("LLM_PROVIDER orders the backups, and an agent's own setting replaces its list", (t) => {
    setKeys(t);
    process.env.LLM_PROVIDER = "fastrouter";
    process.env.LLM_REWORK = "fastrouter:openai/gpt-oss-120b:free";
    t.after(() => { delete process.env.LLM_PROVIDER; delete process.env.LLM_REWORK; });
    const models = Object.fromEntries(getLLMStatus().map((entry) => [entry.agent, entry.models.map((model) => model.label)]));
    assert.equal(models.writer[0], "Google Gemini");
    assert.equal(models.writer[1], "FastRouter");
    assert.equal(models.reviewer[0], "FastRouter");
    assert.equal(models.reviewer.at(-1), "Google Gemini");
    assert.deepEqual(models.rework, ["FastRouter"]);
});

test("repo names and warnings come from GitHub's own data", async (t) => {
    assert.equal(getRepoName("https://github.com/Acme/Filer/tree/main?x=1"), "acme/filer");
    assert.equal(getRepoName("https://github.com/trending"), null);
    assert.equal(getRepoName("https://acme.com/a/b"), null);

    const old = new Date(Date.now() - 100 * 24 * HOUR).toISOString();
    const { warnings } = describeRepo({ ...REPOS[0], forks_count: 2, archived: true, size: 5, pushed_at: old });
    assert.equal(warnings.length, 4);
    assert.equal(describeRepo(REPOS[0]).warnings, undefined);

    t.mock.method(console, "error", () => {});
    t.mock.method(console, "warn", () => {});
    t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
    assert.deepEqual(await verifyStories([{ url: REPOS[0].html_url }]), [{ github: "lookup failed", hackerNews: "lookup failed" }]);
});
