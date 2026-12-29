/**
 * Medium refuses to show its pages to servers, but every author and publication has an open RSS
 * feed with the picture inside. This finds a story's picture there, for stories that didn't come
 * from a Medium feed themselves, such as links from Hacker News.
 */
import { readFeedImage } from "./feedImage.js";

const MAX_FEED_LENGTH = 2000000;

/** Medium's id at the end of a story's address, also on publications with their own domain. */
function getStoryId(pathname) {
    return pathname.match(/(?:-|\/p\/)([0-9a-f]{10,12})\/?$/)?.[1] || null;
}

/** Address of the feed the story should be in, or null when the link doesn't look like Medium. */
export function getMediumFeedUrl(storyUrl) {
    const { hostname, pathname } = new URL(storyUrl);
    if (!getStoryId(pathname)) return null;
    if (!/^(www\.)?medium\.com$/.test(hostname)) return `https://${hostname}/feed`;
    const [owner, slug] = pathname.split("/").filter(Boolean);
    return slug && owner !== "p" ? `https://medium.com/feed/${owner}` : null;
}

/** Address of the story's picture, or null. */
export async function findMediumImage(storyUrl, { timeoutMs, headers }) {
    const feedUrl = getMediumFeedUrl(storyUrl);
    if (!feedUrl) return null;
    try {
        const response = await fetch(feedUrl, {
            headers: { ...headers, Accept: "application/rss+xml, application/xml;q=0.9" },
            signal: AbortSignal.timeout(timeoutMs),
            cache: "no-store",
        });
        if (!response.ok) return null;
        const items = (await response.text()).slice(0, MAX_FEED_LENGTH).match(/<item>[\s\S]*?<\/item>/g) || [];
        const id = getStoryId(new URL(storyUrl).pathname);
        const item = items.find((text) => text.match(/<guid[^>]*>([^<]*)</)?.[1].trim().endsWith(`/${id}`));
        return item ? readFeedImage(item) : null;
    } catch {
        return null;
    }
}
