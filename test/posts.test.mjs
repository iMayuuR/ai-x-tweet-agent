import test from "node:test";
import assert from "node:assert/strict";
import { countTopics, pickHashtags } from "../src/lib/hashtags.js";
import { applyFix, buildDraft } from "../src/lib/posts.js";
import { buildThreadsShareLink, buildXWebIntent } from "../src/lib/platforms.js";
import { articleToText, readmeToText } from "../src/lib/research.js";
import { getThreadsLength, getXWeightedLength } from "../src/lib/tweetText.js";

const REPO = {
    id: 1,
    title: "acme/filer",
    url: "https://github.com/acme/filer",
    description: "Sorts your downloads folder with a local model.",
    details: "Works offline and supports 14 file types.",
    stars: 12345,
};
const ITEM = {
    x: "Your downloads folder is a mess.\n\nFiler sorts it with a local model. Nothing leaves your laptop.",
    threads: [
        "Man. Somebody finally fixed the downloads folder.",
        "You know the one. Hundreds of files called final_v2, and you search for the same PDF every week.",
        "It's called Filer. A local model reads each file and puts it where it belongs. It works offline, supports 14 file types and already has 12.3K stars.",
        "The boring problems are the best ones to hand to AI.",
    ].join("\n\n"),
    hashtags: ["LocalAI", "#Open Source", "ai"],
};

test("one story gives a compact X post and a longer Threads post", () => {
    const { x, threads } = buildDraft(ITEM, REPO);
    assert.deepEqual(x.problems, []);
    assert.deepEqual(threads.problems, []);

    assert.doesNotMatch(x.post, /\n\s*\n/);
    assert.ok(x.post.endsWith(`${REPO.url}\n#LocalAI #OpenSource #AI #GitHub`));
    assert.ok(getXWeightedLength(x.post) <= 280);

    assert.ok(threads.post.startsWith("Man. Somebody finally fixed the downloads folder.\n\n"));
    assert.ok(threads.post.endsWith(`${REPO.url}\n\n#LocalAI`));
    assert.ok(getThreadsLength(threads.post) <= 500);
});

test("hashtags are topped up, but never call a closed product open source", () => {
    const closed = { title: "Acme launches Filer", url: "https://acme.com/filer", description: "" };
    assert.deepEqual(pickHashtags(["OpenSource", "Filer"], closed), ["Filer", "AI"]);
    assert.deepEqual(pickHashtags(undefined, REPO), ["LocalAI", "OpenSource", "AI", "GitHub"]);
});

test("the busiest topic of the day comes first, and unrelated tags are dropped", () => {
    const stories = ["New MCP server for agents", "Agents that book travel", "An agent for spreadsheets"]
        .map((title) => ({ title, url: "https://a.com", description: "" }));
    const story = { ...stories[0], topicCounts: countTopics(stories) };
    assert.deepEqual(pickHashtags(["Bitcoin", "ChatGPT", "server"], story), ["AIAgents", "server", "MCP", "AI"]);
});

test("the Threads topic is a popular one, not a product name", () => {
    const story = { ...REPO, title: "Acme launches Filer", url: "https://acme.com/filer", description: "Sorts files." };
    const { x, threads } = buildDraft({ ...ITEM, hashtags: ["Filer"] }, story);
    assert.ok(x.post.endsWith("#Filer #AI"));
    assert.ok(threads.post.endsWith("#AI"));
});

test("hashtags are dropped before an X post gets too long", () => {
    const { x } = buildDraft({ ...ITEM, x: `${"word ".repeat(47)}end.` }, REPO);
    assert.deepEqual(x.problems, []);
    assert.ok(x.post.includes(REPO.url));
});

test("invented numbers and made-up personal testing are problems", () => {
    const check = (threads) => buildDraft({ ...ITEM, threads: `${ITEM.threads}\n\n${threads}` }, REPO).threads.problems.join();
    assert.match(check("Saves 90% of your day."), /90/);
    assert.match(check("I tested it."), /testing/);
    assert.match(check("I've been using this."), /testing/);
    assert.match(check("I just spent a week on it."), /testing/);
    assert.doesNotMatch(check("I just found this."), /testing/);
});

test("a problem in one post leaves the other one usable", () => {
    const { x, threads } = buildDraft({ ...ITEM, threads: undefined }, REPO);
    assert.deepEqual(x.problems, []);
    assert.deepEqual(threads.problems, ["too short"]);
});

test("a fix changes only the post it names", () => {
    const draft = buildDraft(ITEM, REPO);
    const fixed = applyFix(draft, { id: 1, x: "Filer sorts your downloads folder without the cloud." });
    assert.match(fixed.x.post, /without the cloud/);
    assert.equal(fixed.threads.post, draft.threads.post);
    assert.deepEqual(fixed.hashtags, draft.hashtags);
});

test("the X link has no blank lines, also for posts saved earlier", () => {
    const text = new URL(buildXWebIntent("Hook\n\nBody \r\n \r\nhttps://a.com/b\n\n#AI\n")).searchParams.get("text");
    assert.equal(text, "Hook\nBody\nhttps://a.com/b\n#AI");
});

test("the Threads link keeps paragraphs and sends the last hashtag as the topic", () => {
    const { searchParams } = new URL(buildThreadsShareLink("Hook\n\nBody\n\nhttps://a.com/b\n\n#AI"));
    assert.equal(searchParams.get("text"), "Hook\n\nBody\n\nhttps://a.com/b");
    assert.equal(searchParams.get("tag"), "AI");

    const plain = new URL(buildThreadsShareLink("Hook\n\nhttps://a.com/b#c")).searchParams;
    assert.equal(plain.get("text"), "Hook\n\nhttps://a.com/b#c");
    assert.equal(plain.get("tag"), null);
});

test("Threads counts links in full and emoji as bytes", () => {
    assert.equal(getThreadsLength("abc 🤯"), 8);
    assert.equal(getThreadsLength("https://example.com/a"), 21);
});

test("README and article text keep the prose only", () => {
    const readme = "# Filer\n<img src='a.png'>\n[![Build](https://a.b/c.svg)](https://a.b)\n\nSorts your **downloads** folder with [a model](https://a.b).\n```sh\nnpm install this thing now please\n```\n- Works fully offline &amp; on any laptop";
    assert.equal(readmeToText(readme), "Sorts your downloads folder with a model.\nWorks fully offline & on any laptop");
    const long = "This paragraph explains the launch in enough words to count as a real part of the article.";
    assert.equal(articleToText(`<nav><p>${long}</p></nav><p>Menu</p><p class="a">${long.replace("launch", "<b>launch</b>")}</p>`), long);
});

test("words for the picture are kept only when they fit and are true", () => {
    const picture = (extra) => buildDraft({ ...ITEM, ...extra }, REPO).picture;
    assert.deepEqual(picture({ headline: "Clean Downloads, Free.", subline: "sorted by a local model" }), { headline: "Clean Downloads, Free", subline: "sorted by a local model" });
    assert.deepEqual(picture({ headline: "99x Faster Folders", subline: "a" }), { headline: "", subline: "" });
    assert.equal(picture({ headline: "A headline that is far too long to fit" }).headline, "");
    assert.deepEqual(picture({}), { headline: "", subline: "" });

    const draft = buildDraft({ ...ITEM, headline: "Clean Downloads", subline: "by a local model" }, REPO);
    assert.deepEqual(applyFix(draft, { x: ITEM.x }).picture, draft.picture);
});
