import test from "node:test";
import assert from "node:assert/strict";
import { getMediumFeedUrl } from "../src/lib/mediumFeed.js";
import { researchStory } from "../src/lib/research.js";

const PICTURE = "https://cdn-images-1.medium.com/max/1024/1*abc.png";

test("a Medium story's feed is found for authors, publications and own domains", () => {
    assert.equal(getMediumFeedUrl("https://medium.com/@me/a-story-1f3de88c7e82?source=rss"), "https://medium.com/feed/@me");
    assert.equal(getMediumFeedUrl("https://medium.com/ai-pub/a-story-9702b436fbe6"), "https://medium.com/feed/ai-pub");
    assert.equal(getMediumFeedUrl("https://me.medium.com/a-story-5f4ab80f5823"), "https://me.medium.com/feed");
    assert.equal(getMediumFeedUrl("https://ai.plainenglish.io/a-story-98ed5ad152e8"), "https://ai.plainenglish.io/feed");
    assert.equal(getMediumFeedUrl("https://medium.com/p/98ed5ad152e8"), null);
    assert.equal(getMediumFeedUrl("https://example.com/2026/a-story"), null);
});

test("a blocked Medium link without a feed picture gets the one of the right story", async (t) => {
    const item = (id, src) => `<item><guid isPermaLink="false">https://medium.com/p/${id}</guid><content:encoded><![CDATA[<img src="${src}">]]></content:encoded></item>`;
    t.mock.method(globalThis, "fetch", async (url) => {
        if (String(url) === "https://medium.com/feed/@me") {
            return new Response(item("aaaaaaaaaaaa", "https://x.test/other.png") + item("1f3de88c7e82", PICTURE));
        }
        if (String(url) === PICTURE) return new Response("x", { headers: { "content-type": "image/png" } });
        return new Response("Just a moment", { status: 403 });
    });
    assert.equal((await researchStory("https://medium.com/@me/a-story-1f3de88c7e82")).imageUrl, PICTURE);
    assert.equal((await researchStory("https://medium.com/@me/b-story-bbbbbbbbbbbb")).imageUrl, null);
    assert.equal((await researchStory("https://www.producthunt.com/products/thing")).imageUrl, null);
});
