import test from "node:test";
import assert from "node:assert/strict";
import { buildDraft } from "../src/lib/posts.js";
import { buildDeepLink } from "../src/lib/platforms.js";
import { readmeToText } from "../src/lib/research.js";
import { parseTrendingPage } from "../src/lib/trending.js";
import { getPlatformText, getThreadsLength } from "../src/lib/tweetText.js";

const STORY = {
    id: 1, title: "acme/orbit", url: "https://github.com/acme/orbit", stars: 4321,
    description: "Runs AI agents on your laptop", details: "Works with 12 models.", handle: "@acme",
};
const X = "Your laptop can now run a whole team of AI agents. 🤯\n\nIt's called Orbit, and it's free.\n";
const THREADS = "Someone just put a whole AI team inside a laptop.\n\nIt's called Orbit.\n\nNo cloud.\n12 models.\n\nWho still needs a server for this? Tell me why.";
const TAGS = ["AI", "OpenSource", "AIAgents", "Orbit", "LLM"];

test("the X post is compact: no blank lines, tags, then the link last", () => {
    const { xPost, xProblems } = buildDraft({ x: X, threads: THREADS, hashtags: TAGS }, STORY);
    assert.equal(xPost, [
        "Your laptop can now run a whole team of AI agents. 🤯",
        "It's called Orbit, and it's free.",
        "#AI #OpenSource #AIAgents #Orbit @acme",
        "https://github.com/acme/orbit",
    ].join("\n"));
    assert.deepEqual(xProblems, []);
});

test("the Threads post keeps its paragraphs and gets one topic", () => {
    const { threadsPost, threadsProblems } = buildDraft({ x: X, threads: THREADS, hashtags: TAGS }, STORY);
    assert.equal(threadsPost, `${THREADS}\n\nhttps://github.com/acme/orbit\n\n#AI`);
    assert.deepEqual(threadsProblems, []);
});

test("each version is checked on its own", () => {
    const draft = buildDraft({ x: X, threads: `${THREADS} ${"More words. ".repeat(40)}99 models.`, hashtags: TAGS }, STORY);
    assert.deepEqual(draft.xProblems, []);
    assert.match(draft.threadsProblems.join(), /too long.*99/);
});

test("an editor can fix one version and keep the rest", () => {
    const draft = buildDraft({ x: X, threads: THREADS, hashtags: TAGS }, STORY);
    const fixed = buildDraft({ id: 1, x: "Orbit runs your AI agents on your own laptop, with 12 models." }, STORY, draft);
    assert.match(fixed.xPost, /^Orbit runs/);
    assert.equal(fixed.threadsPost, draft.threadsPost);
});

test("tags are dropped before the text when X is full", () => {
    const { xPost, xProblems } = buildDraft({ x: "word ".repeat(47).trim(), hashtags: TAGS }, STORY);
    assert.match(xPost, /\n#AI #OpenSource\nhttps/);
    assert.deepEqual(xProblems, []);
});

test("tweets saved earlier are sent to X without blank lines", () => {
    const old = { text: "Hook.\n\nWhat it does.\r\n\r\nhttps://a.com\n\n#AI\n" };
    const link = buildDeepLink("x", getPlatformText(old, "x"));
    assert.equal(new URL(link).searchParams.get("text"), "Hook.\nWhat it does.\nhttps://a.com\n#AI");
    assert.equal(getPlatformText(old, "threads"), old.text);
    assert.equal(getPlatformText({ ...old, threadsText: "Story" }, "threads"), "Story");
});

test("Threads counts an emoji as its bytes", () => {
    assert.equal(getThreadsLength("a — b"), 5);
    assert.equal(getThreadsLength("🔥"), 4);
});

test("a README is reduced to its sentences", () => {
    const readme = "# Orbit\n[![CI](https://x/b.svg)](https://x)\n<b>Runs AI agents</b> on your [laptop](https://x) &amp; phone\n```\nnpm install the whole thing now\n```\n| a | b | c | d |\n- **Works** with 12 models";
    assert.equal(readmeToText(readme), "Runs AI agents on your laptop & phone\nWorks with 12 models");
});

test("a trending repo's description skips the buttons around it", () => {
    const row = `<article class="Box-row"><svg><path d="M1"></path></svg> Sponsor Star
        <h2><a href="/acme/orbit">acme / orbit</a></h2><p class="col-9">Runs AI agents on your laptop</p>
        <a href="/acme/orbit/stargazers"><svg><path d="M2"></path></svg> 4,321</a> 900 stars today</article>`;
    assert.equal(parseTrendingPage(row)[0].title, "orbit - Runs AI agents on your laptop");
});
