/**
 * Picture and summary that a feed already carries for a story. Sites such as Medium refuse to show
 * their pages to servers, so this is the only way to get either. Pure functions.
 */

const MIN_WIDTH = 300;
const MAX_SUMMARY_LENGTH = 300;
const BODY_TAGS = ["content:encoded", "content", "description", "summary"];

// Counters, avatars, badges and small thumbnails, none of which show what a story is about.
const NOT_A_PICTURE_RE = /\/_\/stat\?|gravatar\.com|shields\.io|feedburner|\bpixel\b|thumbs\.redditmedia\.com|\.(gif|svg)(\?|$)/i;

const ENTITIES = { lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&" };

function decode(text) {
    return text.replace(/&(?:#(\d+)|#x([\da-f]+)|(lt|gt|quot|apos|nbsp|amp));/gi, (match, decimal, hex, name) => {
        if (name) return ENTITIES[name.toLowerCase()];
        const point = decimal ? Number(decimal) : parseInt(hex, 16);
        return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
    });
}

/** The HTML inside a tag, which feeds either wrap in CDATA or escape. */
function readBody(item, tag) {
    const inner = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"))?.[1].trim() || "";
    const cdata = inner.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
    return cdata ? cdata[1] : decode(inner);
}

function readAttribute(tag, name) {
    const [, double, single] = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i")) || [];
    return decode(double ?? single ?? "").trim();
}

function toPicture(url, tag) {
    const width = parseInt(readAttribute(tag, "width"), 10);
    if (width < MIN_WIDTH || NOT_A_PICTURE_RE.test(url)) return null;
    return /^https:\/\//i.test(url) && URL.canParse(url) ? new URL(url).href : null;
}

/** Address of the story's picture, or null. */
export function readFeedImage(item) {
    for (const [tag] of item.matchAll(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*>/gi)) {
        const kind = readAttribute(tag, "type") || readAttribute(tag, "medium");
        const picture = (!kind || /^image/i.test(kind)) && toPicture(readAttribute(tag, "url"), tag);
        if (picture) return picture;
    }
    for (const name of BODY_TAGS) {
        for (const [tag] of readBody(item, name).matchAll(/<img\b[^>]*>/gi)) {
            const picture = toPicture(readAttribute(tag, "src"), tag);
            if (picture) return picture;
        }
    }
    return null;
}

/** The story's opening words as plain text, or "". */
export function readFeedSummary(item) {
    for (const name of [...BODY_TAGS].reverse()) {
        const text = decode(readBody(item, name).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " "))
            .replace(/\s+/g, " ")
            .replace(/\s*Continue reading on .*$/, "") // Medium's link to the full story
            .replace(/\s*submitted by \/u\/.*$/, "") // Reddit's footer
            .trim();
        if (text.length > MAX_SUMMARY_LENGTH) return `${text.slice(0, MAX_SUMMARY_LENGTH).replace(/\s+\S*$/, "")}…`;
        if (text) return text;
    }
    return "";
}
