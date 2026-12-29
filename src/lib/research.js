/**
 * Opens a story's own page to get facts, an image and an account handle.
 * Everything here comes from the page, never from a model.
 */

import { findMediumImage } from "./mediumFeed.js";

const PAGE_TIMEOUT_MS = 5000;
const IMAGE_TIMEOUT_MS = 2500;
const MIN_IMAGE_WIDTH = 300;
const USER_AGENT = "Mozilla/5.0 (compatible; TweetAgent/1.0)";
const MAX_HTML_LENGTH = 300000;
const MAX_DETAILS_LENGTH = 900;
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

function toHttps(image, pageUrl) {
    if (!image || typeof image !== "string") return null;
    try {
        const url = new URL(image, pageUrl);
        if (url.protocol === "http:") url.protocol = "https:"; // The app can only show https images
        return url.protocol === "https:" && isPublicUrl(url.href) ? url.href : null;
    } catch {
        return null;
    }
}

/** The preview X and Threads will show for the link. */
function readImage(meta, pageUrl) {
    return toHttps(
        meta["og:image:secure_url"] || meta["og:image"] || meta["og:image:url"] || meta["twitter:image"] || meta["twitter:image:src"],
        pageUrl
    );
}

/** False when the preview would be missing or tiny on X and Threads, so that the post gets a card instead. */
async function isUsableImage(imageUrl, meta, timeoutMs) {
    const width = Number(meta["og:image:width"]);
    if (width > 0 && width < MIN_IMAGE_WIDTH) return false;
    try {
        const response = await fetch(imageUrl, {
            headers: { "User-Agent": USER_AGENT, Accept: "image/*" },
            signal: AbortSignal.timeout(timeoutMs),
            cache: "no-store",
        });
        await response.body?.cancel();
        if (DEAD_STATUSES.has(response.status)) return false;
        // A site that blocks this server can still show its image to people.
        return !response.ok || /^(image\/|application\/octet-stream)/i.test(response.headers.get("content-type") || "image/");
    } catch {
        return true;
    }
}

function readHandle(meta) {
    const handle = [meta["twitter:creator"], meta["twitter:site"]].find((value) => /^@\w{1,15}$/.test(value || ""));
    return handle && !PLATFORM_HANDLES.has(handle.toLowerCase()) ? handle : null;
}

function cutAtWord(text) {
    return text.length <= MAX_DETAILS_LENGTH ? text : text.slice(0, MAX_DETAILS_LENGTH).replace(/\s+\S*$/, "");
}

/** The prose of a README: no code, badges, images, link targets or HTML. */
export function readmeToText(markdown) {
    const text = markdown
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "")
        .replace(/!\[[^\]]*\](\([^)]*\)|\[[^\]]*\])/g, "")
        .replace(/\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])/g, "$1")
        .replace(/<[^>]+>/g, "")
        .replace(/[*`]+/g, "");
    const lines = decodeEntities(text)
        .split("\n")
        .map((line) => line.replace(/^[\s>#|-]+/, "").replace(/\s+/g, " ").trim())
        .filter((line) => line.split(" ").length >= 4);
    return cutAtWord(lines.join("\n"));
}

/** The first real paragraphs of an article. */
export function articleToText(html) {
    const body = html.replace(/<(script|style|nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, "");
    const paragraphs = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
        .map(([, inner]) => decodeEntities(inner.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim())
        .filter((text) => text.length >= 80);
    return cutAtWord(paragraphs.join("\n"));
}

/** A repo's page only has a one-line summary, so read its README for the rest. */
async function fetchReadme(url, timeoutMs) {
    const [, owner, repo] = url.match(/^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/?(?:[?#].*)?$/i) || [];
    if (!repo) return "";
    try {
        const response = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/README.md`, {
            signal: AbortSignal.timeout(timeoutMs),
            cache: "no-store",
        });
        return response.ok ? readmeToText((await response.text()).slice(0, MAX_HTML_LENGTH)) : "";
    } catch {
        return "";
    }
}

/**
 * Returns page details, or null when the link is dead or not a public page.
 * `imageUrl` is the link's own preview.
 * `feedImage` is the picture from the story's feed. It counts as the preview only when the page
 * refuses this server: people still see the page's own preview, which is mostly that picture.
 */
export async function researchStory(url, { feedImage = null, timeoutMs = PAGE_TIMEOUT_MS } = {}) {
    if (!isPublicUrl(url)) return null;

    const [page, readme] = await Promise.all([fetchPage(url, feedImage, timeoutMs), fetchReadme(url, timeoutMs)]);
    return page && { ...page, details: readme || page.details };
}

async function checkImage(imageUrl, meta = {}) {
    return imageUrl && isPublicUrl(imageUrl) && await isUsableImage(imageUrl, meta, IMAGE_TIMEOUT_MS) ? imageUrl : null;
}

async function describeUnreadablePage(url, feedImage, timeoutMs) {
    const imageUrl = await checkImage(
        feedImage || await findMediumImage(url, { timeoutMs, headers: { "User-Agent": USER_AGENT } })
    );
    return { description: "", details: "", imageUrl, handle: null };
}

async function fetchPage(url, feedImage, timeoutMs) {
    try {
        const response = await fetch(url, {
            headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
            signal: AbortSignal.timeout(timeoutMs),
            cache: "no-store",
        });
        if (DEAD_STATUSES.has(response.status)) return null;
        // Many sites block bots but work for people, so keep the story.
        if (!response.ok || !response.headers.get("content-type")?.includes("html")) {
            await response.body?.cancel();
            return describeUnreadablePage(url, feedImage, timeoutMs);
        }

        const html = (await response.text()).slice(0, MAX_HTML_LENGTH);
        const meta = readMetaTags(html);
        const pageUrl = response.url || url;
        // Every Google News link has the same Google logo, not the story's picture.
        const isGoogleNews = new URL(pageUrl).hostname === "news.google.com";
        const imageUrl = isGoogleNews ? null : await checkImage(readImage(meta, pageUrl), meta);
        return {
            description: (meta["og:description"] || meta.description || "").slice(0, 600),
            // GitHub's own page text is menus and buttons, so only its README counts.
            details: /^https?:\/\/(www\.)?github\.com\//i.test(url) ? "" : articleToText(html),
            imageUrl,
            handle: readHandle(meta),
        };
    } catch {
        return describeUnreadablePage(url, feedImage, timeoutMs);
    }
}
