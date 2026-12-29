import test from "node:test";
import assert from "node:assert/strict";
import { buildCardUrl, listCardStyles, readCard } from "../src/lib/card.js";

const read = (tweet) => readCard(new URL(buildCardUrl(tweet), "https://app.test").searchParams);

const REPO = "https://github.com/acme/filer";

test("a repo's README card shows its facts, never rounded up", () => {
    const card = read({
        card: { title: "acme/filer", description: "Sorts files 🚀 locally Contribute to acme/filer development by creating an account on GitHub.", url: REPO, stars: 12399, forks: 310, license: "MIT", details: "Filer sorts files." },
    });
    assert.deepEqual(
        [card.style, card.owner, card.name, card.description, card.details, card.stars, card.forks, card.license],
        ["readme", "acme", "filer", "Sorts files locally", "Filer sorts files.", "12.3K", "310", "MIT"]
    );
    assert.equal(read({ card: { title: "acme/filer", description: "acme/filer", url: REPO, details: "x", license: "none" } }).license, "");
});

test("only repos get a README card, and it leads when there is a README", () => {
    assert.deepEqual(listCardStyles({ card: { url: REPO, details: "Text" } }), ["readme", "poster"]);
    assert.deepEqual(listCardStyles({ card: { url: REPO } }), ["poster", "readme"]);
    assert.deepEqual(listCardStyles({ card: { url: "https://medium.com/@me/a", details: "Text" } }), ["poster"]);
    assert.equal(readCard(new URLSearchParams("style=readme&url=https://example.com/a")).style, "poster");
});

test("the poster uses the writer's words, and else the title's own parts", () => {
    const poster = (card) => { const { headline, subline } = read({ card }); return [headline, subline]; };
    assert.deepEqual(poster({ title: "T", headline: "Free Voice AI", subline: "runs on your laptop" }), ["Free Voice AI", "runs on your laptop"]);
    assert.deepEqual(poster({ title: "Kimi K9: open weights for everyone" }), ["Kimi K9", "open weights for everyone"]);
    assert.deepEqual(poster({ title: "acme/filer", description: "Sorts files", url: REPO }), ["filer", "Sorts files"]);
    assert.deepEqual(poster({ title: "A plain title" }), ["A plain title", ""]);
});

test("the scene fits the story and stays the same", () => {
    const scene = (title) => read({ card: { title } }).scene;
    assert.equal(scene("Huge password leak"), "lock");
    assert.equal(scene("Nvidia GPU prices"), "chip");
    assert.equal(scene("Hello there"), scene("Hello there"));
});

test("an older post gets a card from its text", () => {
    const card = read({ text: "🔥 A small thing is out\nIt is fast.\nhttps://www.example.com/a\n#AI" });
    assert.equal(card.headline, "A small thing is out");
    assert.equal(card.site, "example.com");
    assert.equal(card.stars, "");
    assert.equal(read("Plain old tweet").headline, "Plain old tweet");
});

test("long titles are cut at a word, and bad input still gives a card", () => {
    const { headline } = read({ card: { title: "word ".repeat(60), url: "not a url" } });
    assert.ok(headline.length <= 90 && headline.endsWith("word…"));
    assert.equal(readCard(new URLSearchParams("stars=abc&url=%00")).headline, "AI news");
});

test("the card names the site of an article", () => {
    const site = (url) => read({ card: { title: "A", url } }).site;
    assert.equal(site("https://medium.com/@me/a"), "Medium");
    assert.equal(site("https://me.medium.com/a"), "Medium");
    assert.equal(site("https://example.com/a"), "example.com");
    assert.equal(site("https://news.google.com/rss/a"), "");
});
