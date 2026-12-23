import test from "node:test";
import assert from "node:assert/strict";
import { buildDraft } from "../src/lib/posts.js";
import { applyEmoji, assignStyles, findEmojis, findStyleNotes } from "../src/lib/styles.js";

const STORIES = Array.from({ length: 13 }, (_, index) => ({
    id: index + 1,
    title: `acme/agent-${index}`,
    url: `https://github.com/acme/agent-${index}`,
    description: "A coding agent that runs locally. ".repeat(8),
    stars: 1200,
}));
const asPosts = (stories) => stories.map(({ style, emoji }) => ({ text: `a ${emoji.x}`, threadsText: `b ${emoji.threads}`, style }));

test("no emoji repeats in a batch or in the next one, and formats are spread out", () => {
    const first = assignStyles(STORIES);
    const second = assignStyles(STORIES, asPosts(first));
    const emojis = [...first, ...second].flatMap(({ emoji }) => [emoji.x, emoji.threads]);
    assert.equal(new Set(emojis).size, 52);

    for (const batch of [first, second]) {
        assert.equal(new Set(batch.map(({ style }) => style.threads)).size, 12);
        assert.equal(new Set(batch.map(({ style }) => style.x)).size, 9);
    }
});

test("emojis still work after every one has been used", () => {
    let posts = [];
    for (let run = 0; run < 8; run += 1) {
        const batch = assignStyles(STORIES, posts);
        assert.equal(new Set(batch.flatMap(({ emoji }) => [emoji.x, emoji.threads])).size, 26);
        posts = [...asPosts(batch), ...posts];
    }
});

test("a story without numbers or details never gets a format that needs them", () => {
    const thin = { id: 1, title: "Acme launches Filer", url: "https://acme.com", description: "" };
    for (let run = 0; run < 100; run += 1) {
        const [{ style }] = assignStyles([thin]);
        assert.doesNotMatch(style.threads, /^(number|inside|catch|steps|builder)$/);
        assert.doesNotMatch(style.x, /^(number|list|greentext|specs|builder)$/);
    }
});

test("a post keeps one emoji, the assigned one", () => {
    assert.equal(applyEmoji("🚀 Big news 🔥\nMore 👇", "🐙"), "🐙 Big news\nMore");
    assert.equal(applyEmoji("Big news\nMore", "🐙"), "Big news 🐙\nMore");
    assert.equal(applyEmoji("", "🐙"), "");
    assert.deepEqual(findEmojis("5 stars #1 → 🎙️ ok 🧑‍💻"), ["🎙️", "🧑‍💻"]);

    const story = { ...STORIES[0], emoji: { x: "🐙", threads: "🎙️" } };
    const draft = buildDraft({ x: "Agent 0 writes the code while you sleep 🚀.", threads: "word ".repeat(20) }, story);
    assert.deepEqual(findEmojis(draft.x.post), ["🐙"]);
    assert.deepEqual(findEmojis(draft.threads.post), ["🎙️"]);
});

test("worn-out phrases and repeated openings are noted", () => {
    assert.match(findStyleNotes("This is actually wild. A model...", []).join(), /worn-out/);
    assert.match(findStyleNotes("Someone just built an ocean.", ["🐙 Someone just built a city."]).join(), /opens like/);
    assert.deepEqual(findStyleNotes("Your laptop can do this.", ["Someone just built a city.", null]), []);
});
