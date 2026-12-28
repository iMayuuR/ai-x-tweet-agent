import test from "node:test";
import assert from "node:assert/strict";
import { buildCardUrl, readCard } from "../src/lib/card.js";

const read = (tweet) => readCard(new URL(buildCardUrl(tweet), "https://app.test").searchParams);

test("a repo's card shows its name, owner and stars, never rounded up", () => {
    const card = read({
        text: "x",
        card: { title: "acme/filer", description: "Sorts files 🚀 locally", url: "https://github.com/acme/filer", stars: 12399 },
    });
    assert.equal(card.title, "filer");
    assert.equal(card.label, "acme");
    assert.equal(card.description, "Sorts files locally");
    assert.equal(card.stars, "12.3K");
    assert.equal(card.host, "github.com");
});

test("a repo without a description does not repeat its path", () => {
    assert.equal(read({ card: { title: "acme/filer", url: "https://github.com/acme/filer" } }).description, "");
});

test("an older post gets a card from its text", () => {
    const card = read({ text: "🔥 A new model is out\nIt is fast.\nhttps://www.example.com/a\n#AI" });
    assert.equal(card.title, "A new model is out");
    assert.equal(card.host, "example.com");
    assert.equal(card.stars, "");
    assert.equal(read("Plain old tweet").title, "Plain old tweet");
});

test("long titles are cut at a word, and bad input still gives a card", () => {
    const { title } = read({ card: { title: "word ".repeat(60), url: "not a url" } });
    assert.ok(title.length <= 110 && title.endsWith("word…"));
    assert.equal(readCard(new URLSearchParams("stars=abc&url=%00")).title, "AI news");
});

test("the card names the site of an article", () => {
    assert.equal(read({ card: { title: "A", url: "https://medium.com/@me/a" } }).label, "Medium");
    assert.equal(read({ card: { title: "A", url: "https://me.medium.com/a" } }).label, "Medium");
    assert.equal(read({ card: { title: "A", url: "https://example.com/a" } }).label, "AI news");
});
