// Pure text helpers for tweets: X length, light cleanup and validation.
// Rule of thumb: a tweet that fits on X is never rewritten.

export const X_MAX_TWEET_LENGTH = 280;
export const THREADS_MAX_LENGTH = 500;
const X_URL_LENGTH = 23;

const URL_GLOBAL_RE = /(?:https?:\/\/|www\.)\S+/gi;
const TRAILING_PUNCTUATION_RE = /[),.!?;:]+$/;

// Script names with the u flag, so that emoji can't match by accident.
const FOREIGN_SCRIPT_RE =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Arabic}\p{Script=Cyrillic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Devanagari}]+/gu;

// Splits after a finished sentence, keeping the whitespace with the sentence before it.
const SENTENCE_BOUNDARY_RE = /(?<=[.!?]["')\]]?\s+)(?<!\b(?:vs|e\.g|i\.e)\.\s+)(?=[^\p{Ll}\s])/u;

// An ending that shows the text was cut off, e.g. "It does things for devs and..."
const CUT_OFF_RE = /(?:\.\.\.|…|[,:;]|\b(?:and|or|with|for|to|from|of|the|a|an))$/i;

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

function normalizeUrlToken(token) {
    return token.replace(TRAILING_PUNCTUATION_RE, "");
}

function isLikelyValidUrlToken(token) {
    const raw = normalizeUrlToken(token);
    try {
        const { hostname } = new URL(/^www\./i.test(raw) ? `https://${raw}` : raw);
        return hostname.includes(".") && !hostname.endsWith(".") && /[a-z]/i.test(hostname);
    } catch {
        return false;
    }
}

// X counts Latin text and common punctuation as 1, and everything else as 2.
function getCodePointWeight(codePoint) {
    const isLight =
        codePoint <= 4351 ||
        (codePoint >= 8192 && codePoint <= 8205) ||
        (codePoint >= 8208 && codePoint <= 8223) ||
        (codePoint >= 8242 && codePoint <= 8247);
    return isLight ? 1 : 2;
}

/** Length as X counts it: every link is 23, every emoji is 2. */
export function getXWeightedLength(text) {
    if (typeof text !== "string") return 0;

    let total = 0;
    const withoutUrls = text.replace(URL_GLOBAL_RE, (token) => {
        total += X_URL_LENGTH;
        return token.slice(normalizeUrlToken(token).length);
    });

    for (const { segment } of graphemes.segment(withoutUrls)) {
        if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(segment)) {
            total += 2;
        } else {
            for (const char of segment) total += getCodePointWeight(char.codePointAt(0));
        }
    }

    return total;
}

/** Length as Threads counts it: an emoji counts as its UTF-8 bytes, everything else as 1. */
export function getThreadsLength(text) {
    let total = 0;
    for (const { segment } of graphemes.segment(typeof text === "string" ? text : "")) {
        total += /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(segment)
            ? new TextEncoder().encode(segment).length
            : segment.length;
    }
    return total;
}

/** Removes blank lines and spaces around line breaks, for the compact look on X. */
export function compactLines(text) {
    return (typeof text === "string" ? text : "").replace(/\s*[\r\n]\s*/g, "\n").trim();
}

/**
 * The text to post on a platform. Tweets saved before each platform had its own text only
 * have `text`, sometimes with blank lines, so X is always compacted here.
 */
export function getPlatformText(tweet, platform) {
    const text = (typeof tweet === "string" ? tweet : tweet?.text) || "";
    return platform === "threads" ? tweet?.threadsText || text : compactLines(text);
}

/** Shortens at a word boundary and marks the cut with an ellipsis. */
export function shortenAtWord(text, maxLength) {
    const value = (text || "").trim();
    if (value.length <= maxLength) return value;
    const sliced = value.slice(0, maxLength);
    const cutAt = sliced.lastIndexOf(" ");
    return `${(cutAt > 0 ? sliced.slice(0, cutAt) : sliced).replace(/[\s,.;:–—-]+$/, "")}…`;
}

// Drops spare hashtags, then whole sentences from the end. The opening sentence and
// any sentence holding the link always stay. The result can still be too long, in
// which case validateTweetText rejects it: no tweet is better than a mangled one.
function fitToXLimit(text) {
    let output = text;

    const spareHashtagRe = /(#\w+)\s+#\w+(?=[^#]*$)/;
    while (getXWeightedLength(output) > X_MAX_TWEET_LENGTH && spareHashtagRe.test(output)) {
        output = output.replace(spareHashtagRe, "$1");
    }

    const sentences = output.split(SENTENCE_BOUNDARY_RE);
    for (let i = sentences.length - 1; i > 0 && getXWeightedLength(output) > X_MAX_TWEET_LENGTH; i -= 1) {
        if (sentences[i].search(URL_GLOBAL_RE) !== -1) continue;
        sentences.splice(i, 1);
        output = sentences.join("").trim();
    }

    return output;
}

/** Cleans a tweet for posting. Tweets that already fit on X come back unchanged. */
export function hardenTweetText(text) {
    let output = (typeof text === "string" ? text : "").trim();

    if (output.search(FOREIGN_SCRIPT_RE) !== -1) {
        output = output.replace(FOREIGN_SCRIPT_RE, "").replace(/[ \t]{2,}/g, " ").trim();
    }

    return getXWeightedLength(output) > X_MAX_TWEET_LENGTH ? fitToXLimit(output) : output;
}

/** Lists the reasons a tweet can't be posted. Style is left to the prompt. */
export function validateTweetText(text) {
    const value = typeof text === "string" ? text.trim() : "";
    if (!value) return ["empty text"];

    const issues = [];
    const xLength = getXWeightedLength(value);
    const urls = value.match(URL_GLOBAL_RE) || [];

    if (xLength > X_MAX_TWEET_LENGTH) issues.push(`too long for X (${xLength}/${X_MAX_TWEET_LENGTH})`);
    if (!urls.length) issues.push("missing link");
    if (!urls.every(isLikelyValidUrlToken)) issues.push("broken link");
    if (CUT_OFF_RE.test(value)) issues.push("truncated ending");

    return issues;
}
