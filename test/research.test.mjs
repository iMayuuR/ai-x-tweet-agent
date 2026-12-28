import test from "node:test";
import assert from "node:assert/strict";
import { researchStory } from "../src/lib/research.js";

const PAGE = "https://news.test/story";
const IMAGE = "https://news.test/preview.png";

/** Image address the research gives for a page with these meta tags and this answer for the image. */
async function findImage(t, imageResponse, extraMeta = "") {
    const html = `<meta property="og:image" content="${IMAGE}">${extraMeta}`;
    t.mock.method(globalThis, "fetch", async (url) => {
        if (String(url) !== PAGE) return imageResponse();
        return new Response(html, { headers: { "content-type": "text/html" } });
    });
    return (await researchStory(PAGE)).imageUrl;
}

const image = (status) => () => new Response("x", { status, headers: { "content-type": "image/png" } });

test("a working preview is kept, also when the site blocks this server", async (t) => {
    assert.equal(await findImage(t, image(200)), IMAGE);
    assert.equal(await findImage(t, image(403)), IMAGE);
    assert.equal(await findImage(t, () => { throw new Error("offline"); }), IMAGE);
});

test("a missing, tiny or fake preview is dropped, so the post gets a card", async (t) => {
    assert.equal(await findImage(t, image(404)), null);
    assert.equal(await findImage(t, () => new Response("<html>", { headers: { "content-type": "text/html" } })), null);
    assert.equal(await findImage(t, image(200), '<meta property="og:image:width" content="96">'), null);
});

test("the feed's picture is used only when the page refuses this server", async (t) => {
    const feedImage = "https://cdn.test/feed.png";
    let page = () => new Response("Just a moment", { status: 403 });
    t.mock.method(globalThis, "fetch", async (url) => (String(url) === PAGE ? page() : image(200)()));
    assert.equal((await researchStory(PAGE, { feedImage })).imageUrl, feedImage);
    assert.equal((await researchStory(PAGE)).imageUrl, null);

    page = () => new Response("<title>No preview here</title>", { headers: { "content-type": "text/html" } });
    assert.equal((await researchStory(PAGE, { feedImage })).imageUrl, null);
});
