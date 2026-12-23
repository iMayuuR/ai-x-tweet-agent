/**
 * Opens a story's own page to get facts, an image and an account handle.
 * Everything here comes from the page, never from a model.
 */

const PAGE_TIMEOUT_MS = 5000;
const MAX_HTML_LENGTH = 300000;
const DEAD_STATUSES = new Set([404, 410]);

// On these sites twitter:site is the platform, not the author or the project.
const PLATFORM_HANDLES = new Set([
    "@github", "@medium", "@thepracticaldev", "@reddit", "@producthunt", "@ycombinator", "@youtube", "@substack",
]);

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text) {
    return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (match, code) => {
        if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? match;
        const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
    });
}

function readMetaTags(html) {
    const meta = {};
    for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
        const attrs = {};
        for (const [, name, double, single] of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
            attrs[name.toLowerCase()] = double ?? single;
        }
        const key = (attrs.property || attrs.name || "").toLowerCase();
        if (key && attrs.content && !(key in meta)) meta[key] = decodeEntities(attrs.content).trim();
    }
    return meta;
}

/** Only public web addresses: feeds are written by strangers. */
export function isPublicUrl(value) {
    try {
        const { protocol, hostname } = new URL(value);
        const isIp = /^[\d.]+$/.test(hostname) || hostname.startsWith("[");
        return /^https?:$/.test(protocol) && hostname.includes(".") && !isIp && !/\.(local|internal)$/i.test(hostname);
    } catch {
        return false;
    }
}

function readImage(meta, pageUrl) {
    const image = meta["og:image:secure_url"] || meta["og:image"] || meta["twitter:image"];
    if (!image) return null;
    try {
        const url = new URL(image, pageUrl);
        return url.protocol === "https:" ? url.href : null;
    } catch {
        return null;
    }
}

function readHandle(meta) {
    const handle = [meta["twitter:creator"], meta["twitter:site"]].find((value) => /^@\w{1,15}$/.test(value || ""));
    return handle && !PLATFORM_HANDLES.has(handle.toLowerCase()) ? handle : null;
}

/** Returns page details, or null when the link is dead or not a public page. */
export async function researchStory(url, timeoutMs = PAGE_TIMEOUT_MS) {
    if (!isPublicUrl(url)) return null;

    const nothing = { description: "", imageUrl: null, handle: null };
    try {
        const response = await fetch(url, {
            headers: { "User-Agent": "Mozilla/5.0 (compatible; TweetAgent/1.0)", Accept: "text/html" },
            signal: AbortSignal.timeout(timeoutMs),
            cache: "no-store",
        });
        if (DEAD_STATUSES.has(response.status)) return null;
        // Many sites block bots but work for people, so keep the story.
        if (!response.ok || !response.headers.get("content-type")?.includes("html")) return nothing;

        const meta = readMetaTags((await response.text()).slice(0, MAX_HTML_LENGTH));
        return {
            description: (meta["og:description"] || meta.description || "").slice(0, 600),
            imageUrl: readImage(meta, response.url || url),
            handle: readHandle(meta),
        };
    } catch {
        return nothing;
    }
}
