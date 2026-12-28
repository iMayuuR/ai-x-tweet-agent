import test from "node:test";
import assert from "node:assert/strict";
import { readFeedImage, readFeedSummary } from "../src/lib/feedImage.js";

const PICTURE = "https://cdn-images-1.medium.com/max/1200/1*abc.png";
const PIXEL = '<img src="https://medium.com/_/stat?event=post.clientViewed&referrerSource=full_rss" width="1" height="1" alt="">';

test("a Medium tag feed gives the story's picture and opening words", () => {
    const item = `<item><title>x</title><description><![CDATA[<div class="medium-feed-item"><p class="medium-feed-image"><a href="https://medium.com/p/1"><img src="${PICTURE}" width="1200"></a></p><p class="medium-feed-snippet">Agents can now &amp; then plan.</p><p class="medium-feed-link"><a href="https://medium.com/p/1">Continue reading on Medium »</a></p></div>]]></description></item>`;
    assert.equal(readFeedImage(item), PICTURE);
    assert.equal(readFeedSummary(item), "Agents can now & then plan.");
});

test("Medium's view counter is never taken for a picture", () => {
    assert.equal(readFeedImage(`<item><content:encoded><![CDATA[<p>Hi</p>${PIXEL}]]></content:encoded></item>`), null);
    assert.equal(readFeedImage(`<item><content:encoded><![CDATA[${PIXEL}<img alt="" src="${PICTURE}">]]></content:encoded></item>`), PICTURE);
});

test("escaped HTML and media tags work, and small or non-image ones are skipped", () => {
    assert.equal(readFeedImage(`<entry><content type="html">&lt;img src=&quot;https://a.test/p.png?w=1&amp;amp;h=2&quot;&gt;</content></entry>`), "https://a.test/p.png?w=1&h=2");
    assert.equal(readFeedImage('<item><media:content url="https://a.test/v.mp4" type="video/mp4"/><media:thumbnail url="https://a.test/t.jpg" width="640"/></item>'), "https://a.test/t.jpg");
    assert.equal(readFeedImage('<item><media:thumbnail url="https://a.test/t.jpg" width="140"/></item>'), null);
    assert.equal(readFeedImage('<item><enclosure url="http://a.test/t.jpg" type="image/jpeg"/></item>'), null);
});

test("a feed item without a body has neither", () => {
    assert.equal(readFeedImage("<item><title>x</title></item>"), null);
    assert.equal(readFeedSummary("<item><title>x</title></item>"), "");
});
