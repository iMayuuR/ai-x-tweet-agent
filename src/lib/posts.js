/**
 * Turns the writer's answer into two finished posts for one story: a compact one for X and a
 * longer one for Threads. Pure functions: links, handles and checks come from the real story.
 */
import {
    THREADS_MAX_LENGTH,
    X_MAX_TWEET_LENGTH,
    getThreadsLength,
    getXWeightedLength,
    removeBlankLines,
} from "./tweetText.js";

export const MAX_HASHTAGS = 4;
export const X_TEXT_LIMIT = 170;
export const THREADS_TEXT_LIMIT = 380;
const MIN_X_LENGTH = 40;
const MIN_THREADS_LENGTH = 150;

const URL_RE = /https?:\/\/\S+|www\.\S+/gi;

// Posts go out under a real person's name, so they must not claim work that nobody did.
const FAKE_EXPERIENCE_RE =
    /\b(?:I|we)(?:['’]ve| have)?(?: just| personally| finally| already| actually)* (?:test(?:ed)?|tried|used|spent|installed|ran|built|switched|benchmarked|been (?:using|testing|playing))\b/i;

/** Calling a closed product open source would be a false claim, so check that tag against the story. */
function isOpenSource(story) {
    return isOnGitHub(story)
        || /\/\/(www\.)?gitlab\.com\//i.test(story.url)
        || /open[\s-]?(source|weight)/i.test(`${story.title} ${story.description} ${story.note ?? ""}`);
}

function isOnGitHub(story) {
    return /\/\/(www\.)?github\.com\//i.test(story.url);
}

/** The writer's tags first, then popular ones that are true for the story. */
export function pickHashtags(hashtags, story) {
    const tags = (Array.isArray(hashtags) ? hashtags : [])
        .map((tag) => String(tag).replace(/[^\p{L}\p{N}_]/gu, ""))
        .filter((tag) => /\p{L}/u.test(tag) && tag.length <= 30)
        .filter((tag) => !/^open_?source/i.test(tag) || isOpenSource(story));
    const popular = [isOpenSource(story) && "OpenSource", "AI", isOnGitHub(story) && "GitHub"].filter(Boolean);

    const unique = new Map();
    for (const tag of [...tags.slice(0, MAX_HASHTAGS), ...popular]) {
        const key = tag.toLowerCase();
        if (!unique.has(key)) unique.set(key, tag);
    }
    return [...unique.values()].slice(0, MAX_HASHTAGS);
}

function normalizeNumber(value) {
    return value.replace(/,/g, "").replace(/\.0+$/, "");
}

/** Numbers of two digits or more that the story never mentions. */
function findInventedNumbers(text, story) {
    const facts = [
        story.title, story.description, story.details, story.note, story.stars, story.heat && Math.round(story.heat),
    ].filter(Boolean).join(" ");
    const numbers = (value) => (value.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => normalizeNumber(n.replace(/,$/, "")));
    const known = new Set(numbers(facts));
    if (story.stars >= 1000) {
        const thousands = story.stars / 1000;
        [Math.floor(thousands), Math.round(thousands), Math.floor(thousands * 10) / 10, thousands.toFixed(1)]
            .forEach((n) => known.add(normalizeNumber(String(n))));
        known.add(String(Math.floor(thousands) * 1000));
    }
    return numbers(text).filter((n) => n.length > 1 && !known.has(n));
}

/** Remove links, handles and closing hashtags: the app adds the real ones. */
function cleanText(value) {
    return (typeof value === "string" ? value : "")
        .replace(URL_RE, "")
        .replace(/(\s+[#@]\w+)+\s*$/, "")
        .replace(/(^|\s)@(?=\w)/g, "$1")
        .replace(/[^\S\n]+/g, " ")
        .replace(/ ?\n ?/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

/** Text, link, then the handle and as many hashtags as fit. */
function composeForX(text, hashtags, story) {
    const compose = (tags, handle) => {
        const footer = [handle, ...tags.map((tag) => `#${tag}`)].filter(Boolean).join(" ");
        return [text, story.url, footer].filter(Boolean).join("\n");
    };
    const options = [compose(hashtags, story.handle)];
    for (let count = hashtags.length; count >= 0; count -= 1) options.push(compose(hashtags.slice(0, count), null));
    return options.find((option) => getXWeightedLength(option) <= X_MAX_TWEET_LENGTH) || options.at(-1);
}

/** Threads gives a post one topic only, so it gets one hashtag. */
function composeForThreads(text, hashtags, story) {
    const withLink = `${text}\n\n${story.url}`;
    const withTopic = hashtags.length ? `${withLink}\n\n#${hashtags[0]}` : withLink;
    return getThreadsLength(withTopic) <= THREADS_MAX_LENGTH ? withTopic : withLink;
}

function findProblems({ text, post, story, minLength, maxLength, measure }) {
    const problems = [];
    const length = measure(post);
    if (length > maxLength) problems.push(`${length - maxLength} characters too long`);
    if (text.length < minLength) problems.push("too short");
    const invented = findInventedNumbers(text, story);
    if (invented.length) problems.push(`numbers not in the story: ${invented.join(", ")}`);
    if (FAKE_EXPERIENCE_RE.test(text)) problems.push("claims personal use or testing that did not happen");
    return problems;
}

/** `item` is a model's answer: { x, threads, hashtags }. */
export function buildDraft(item, story) {
    const hashtags = pickHashtags(item?.hashtags, story);

    const xText = removeBlankLines(cleanText(item?.x));
    const xPost = composeForX(xText, hashtags, story);
    const threadsText = cleanText(item?.threads);
    const threadsPost = composeForThreads(threadsText, hashtags, story);

    return {
        story,
        hashtags,
        x: {
            text: xText,
            post: xPost,
            problems: findProblems({
                text: xText, post: xPost, story,
                minLength: MIN_X_LENGTH, maxLength: X_MAX_TWEET_LENGTH, measure: getXWeightedLength,
            }),
        },
        threads: {
            text: threadsText,
            post: threadsPost,
            problems: findProblems({
                text: threadsText, post: threadsPost, story,
                minLength: MIN_THREADS_LENGTH, maxLength: THREADS_MAX_LENGTH, measure: getThreadsLength,
            }),
        },
    };
}

/** Apply an editor's fix. Whatever the fix leaves out stays as it was. */
export function applyFix(draft, fix) {
    return buildDraft({
        x: fix?.x || draft.x.text,
        threads: fix?.threads || draft.threads.text,
        hashtags: Array.isArray(fix?.hashtags) && fix.hashtags.length ? fix.hashtags : draft.hashtags,
    }, draft.story);
}
