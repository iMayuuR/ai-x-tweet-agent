const HOUR = 3600;
const FETCH_TIMEOUT_MS = 8000;
const FRESH_WINDOWS_HOURS = [24, 48];
const MIN_FRESH_ITEMS = 15;
const MAX_TRENDING_ITEMS = 8;
const MAX_CLOCK_SKEW = HOUR;

const TRACKING_PARAM_RE = /^(utm_|ref$|ref_|source$|fbclid$|gclid$)/i;
const STOP_WORDS = new Set([
    "the", "and", "for", "with", "from", "that", "this", "you", "your", "are", "was", "has", "have", "its",
    "new", "now", "how", "why", "what", "can", "just", "into", "out", "all", "not", "but", "will",
    "show", "ask", "tool", "tools", "app", "launch", "launches", "launched", "release", "releases", "released",
    "introducing", "announces", "update", "updated",
]);

/**
 * Fetch without the Next.js data cache. `next.revalidate` serves the old response
 * first and refreshes behind it, so a once-a-day job would always read yesterday's feed.
 */
export function fetchFresh(url, options = {}) {
    return fetch(url, {
        ...options,
        cache: "no-store",
        signal: options.signal || AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
}

/** Feed date to unix seconds. Returns 0 when missing or invalid, so undated items never pass as fresh. */
export function parseFeedDate(raw = "") {
    const time = Date.parse(raw.replace("<![CDATA[", "").replace("]]>", "").trim());
    return Number.isFinite(time) ? Math.floor(time / 1000) : 0;
}

export function normalizeUrl(raw = "") {
    try {
        const url = new URL(raw);
        const params = [...url.searchParams]
            .filter(([key]) => !TRACKING_PARAM_RE.test(key))
            .map(([key, value]) => `${key}=${value}`)
            .sort()
            .join("&");
        const host = url.hostname.toLowerCase().replace(/^www\./, "");
        const path = url.pathname.replace(/\/+$/, "").toLowerCase();
        return `${host}${path}${params ? `?${params}` : ""}`;
    } catch {
        return "";
    }
}

function extractUrls(text = "") {
    return (text.match(/https?:\/\/\S+/g) || [])
        .map((url) => normalizeUrl(url.replace(/[.,!?;:)\]]+$/, "")))
        .filter(Boolean);
}

function storyTokens(text = "") {
    return new Set(
        text
            .toLowerCase()
            .replace(/https?:\/\/\S+/g, " ")
            .replace(/[^\p{L}\p{N}.]+/gu, " ")
            .split(" ")
            .map((token) => token.replace(/^\.+|\.+$/g, ""))
            .filter((token) => (token.length > 2 || /\d/.test(token)) && !STOP_WORDS.has(token))
    );
}

/** Share of the smaller token set found in the other one; 0 when there is too little text to judge. */
function overlap(a, b) {
    const [small, large] = a.size <= b.size ? [a, b] : [b, a];
    if (small.size < 3) return 0;
    let shared = 0;
    for (const token of small) if (large.has(token)) shared += 1;
    return shared / small.size;
}

/** Numbers identify versions, so "GPT 5.6" and "GPT 5.7" are never the same story. */
function numbersConflict(a, b) {
    const numbersA = [...a].filter((token) => /\d/.test(token));
    const numbersB = [...b].filter((token) => /\d/.test(token));
    return numbersA.length > 0 && numbersB.length > 0 && !numbersA.some((token) => numbersB.includes(token));
}

function isSameStory(a, b, threshold) {
    return !numbersConflict(a, b) && overlap(a, b) >= threshold;
}

/** Drop stories that an earlier tweet already covered, matched by link or by title. */
export function removeUsedStories(items = [], usedTexts = []) {
    const usedUrls = new Set(usedTexts.flatMap(extractUrls));
    const usedTokens = usedTexts.map(storyTokens);

    return items.filter((item) => {
        if (usedUrls.has(normalizeUrl(item.url))) return false;
        const tokens = storyTokens(item.title);
        return !usedTokens.some((used) => used.size >= tokens.size && isSameStory(tokens, used, 0.75));
    });
}

/** Merge reports of one story. The first item wins, and `coverage` counts the distinct sources. */
export function mergeSameStory(items = []) {
    const stories = [];

    for (const item of items) {
        const url = normalizeUrl(item.url);
        const tokens = storyTokens(item.title);
        const match = stories.find((story) => (url && story.url === url) || isSameStory(tokens, story.tokens, 0.7));
        if (match) {
            match.sources.add(item.source);
        } else {
            stories.push({ item, url, tokens, sources: new Set([item.source]) });
        }
    }

    return stories.map(({ item, sources }) => ({ ...item, coverage: sources.size }));
}

function isWithin(item, now, hours) {
    return item.timestamp >= now - hours * HOUR && item.timestamp <= now + MAX_CLOCK_SKEW;
}

/**
 * Pick unused stories from the last 24h, widening to 48h only when there are too few.
 * Items flagged `trending` skip the age and relevance checks (their fetcher decides both) and come first.
 */
export function selectFreshItems(items = [], options = {}) {
    const {
        now = Date.now() / 1000,
        isRelevant = () => true,
        usedTexts = [],
        sourceWeight = () => 50,
        minItems = MIN_FRESH_ITEMS,
    } = options;

    const unused = removeUsedStories(items, usedTexts);
    const trending = unused.filter((item) => item.trending).slice(0, MAX_TRENDING_ITEMS);
    const news = unused.filter((item) => !item.trending && isRelevant(item));

    const score = (item) => {
        const ageHours = Math.max(0, (now - item.timestamp) / HOUR);
        return sourceWeight(item.source) + 40 * (1 - ageHours / 24) + 15 * Math.min(3, item.coverage - 1);
    };

    let selected = [];
    for (const hours of FRESH_WINDOWS_HOURS) {
        const recent = news
            .filter((item) => isWithin(item, now, hours))
            .sort((a, b) => b.timestamp - a.timestamp);
        const merged = mergeSameStory([...trending, ...recent]);
        selected = [
            ...merged.filter((item) => item.trending),
            ...merged.filter((item) => !item.trending).sort((a, b) => score(b) - score(a)),
        ];
        if (selected.length >= minItems) break;
    }

    return selected;
}

/** Find the story a tweet is about, by link first and then by title. */
export function findStoryForTweet(text = "", items = []) {
    const urls = new Set(extractUrls(text));
    const byUrl = items.find((item) => urls.has(normalizeUrl(item.url)));
    if (byUrl) return byUrl;

    const tokens = storyTokens(text);
    return items.find((item) => isSameStory(storyTokens(item.title), tokens, 0.75)) || null;
}
