/**
 * Turns the writer's answer into finished posts: a compact one for X and a longer one for Threads.
 * Links, handles and limits are handled here, so a model can't get them wrong.
 */

import {
    THREADS_MAX_LENGTH, X_MAX_TWEET_LENGTH, compactLines, getThreadsLength, getXWeightedLength,
} from "./tweetText.js";

export const MAX_X_HASHTAGS = 4;
const MIN_X_TEXT_LENGTH = 50;
const MIN_THREADS_TEXT_LENGTH = 120;
const MAX_HASHTAG_LENGTH = 30;

const URL_RE = /https?:\/\/\S+|www\.\S+/gi;

/** Removes what the app adds itself: links, @ signs and closing hashtags. */
function cleanText(value) {
    return String(value || "")
        .replace(URL_RE, "")
        .replace(/(\s+[#@]\w+)+\s*$/, "")
        .replace(/(^|\s)@(?=\w)/g, "$1")
        .replace(/\r\n?/g, "\n")
        .replace(/[^\S\n]+/g, " ")
        .replace(/ ?\n ?/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

/** Calling a closed product open source would be a false claim, so check that tag against the story. */
function isOpenSource(story) {
    return /\/\/(www\.)?(github|gitlab)\.com\//i.test(story.url)
        || /open[\s-]?(source|weight)/i.test(`${story.title} ${story.description} ${story.note ?? ""}`);
}

function cleanHashtags(hashtags, story) {
    const tags = (Array.isArray(hashtags) ? hashtags : [])
        .map((tag) => String(tag).replace(/[^\p{L}\p{N}_]/gu, ""))
        .filter((tag) => /\p{L}/u.test(tag) && tag.length <= MAX_HASHTAG_LENGTH)
        .filter((tag) => !/^open_?source/i.test(tag) || isOpenSource(story));
    const unique = new Map();
    for (const tag of tags) {
        if (!unique.has(tag.toLowerCase())) unique.set(tag.toLowerCase(), tag);
    }
    return [...unique.values()].slice(0, MAX_X_HASHTAGS);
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

/** No blank lines, and the link comes last. Tags and the handle are dropped until it fits. */
function composeXPost(text, hashtags, story) {
    const compose = (tags, handle) => {
        const footer = [...tags.map((tag) => `#${tag}`), handle].filter(Boolean).join(" ");
        return [text, footer, story.url].filter(Boolean).join("\n");
    };
    const options = [compose(hashtags, story.handle)];
    for (let count = hashtags.length; count >= 0; count -= 1) options.push(compose(hashtags.slice(0, count), null));
    return options.find((option) => getXWeightedLength(option) <= X_MAX_TWEET_LENGTH) || options.at(-1);
}

/** Threads turns only the first hashtag into a topic, so it gets one. */
function composeThreadsPost(text, hashtags, story) {
    const compose = (tag) => [text, story.url, tag && `#${tag}`].filter(Boolean).join("\n\n");
    const full = compose(hashtags[0]);
    return getThreadsLength(full) <= THREADS_MAX_LENGTH ? full : compose(null);
}

function findProblems({ text, minLength, over, story }) {
    const problems = [];
    if (over > 0) problems.push(`${over} characters too long`);
    if (text.length < minLength) problems.push("too short");
    const invented = findInventedNumbers(text, story);
    if (invented.length) problems.push(`numbers not in the story: ${invented.join(", ")}`);
    return problems;
}

/**
 * `item` is the model's { x, threads, hashtags }. With `previous`, fields the model left out keep
 * their earlier text, so an editor can fix one version alone.
 */
export function buildDraft(item, story, previous = null) {
    const x = item?.x ? compactLines(cleanText(item.x)) : previous?.x || "";
    const threads = item?.threads ? cleanText(item.threads) : previous?.threads || "";
    const hashtags = Array.isArray(item?.hashtags) ? cleanHashtags(item.hashtags, story) : previous?.hashtags || [];

    const xPost = composeXPost(x, hashtags, story);
    const threadsPost = composeThreadsPost(threads, hashtags, story);

    return {
        story, x, threads, hashtags, xPost, threadsPost,
        xProblems: findProblems({
            text: x, minLength: MIN_X_TEXT_LENGTH, over: getXWeightedLength(xPost) - X_MAX_TWEET_LENGTH, story,
        }),
        threadsProblems: findProblems({
            text: threads, minLength: MIN_THREADS_TEXT_LENGTH, over: getThreadsLength(threadsPost) - THREADS_MAX_LENGTH, story,
        }),
    };
}
