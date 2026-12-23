/**
 * Looks a story up on GitHub and Hacker News, so the reviewer judges it on live numbers
 * instead of on what the story says about itself. A source that fails is left out.
 */
import { fetchFresh, normalizeUrl } from "./freshness.js";
import { hasSuspiciousStars, searchRepos } from "./trending.js";

const DAY_MS = 86400000;
const HN_TIMEOUT_MS = 4000;
const HN_WINDOW_DAYS = 30;
const STALE_PUSH_DAYS = 60;

/** "owner/name" in lower case for any address inside a GitHub repo, else null. */
export function getRepoName(url) {
    const [, owner, name] = normalizeUrl(url).match(/^github\.com\/([\w.-]+)\/([\w.-]+)/) || [];
    return name ? `${owner}/${name.replace(/\.git$/, "")}` : null;
}

const daysSince = (date) => Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / DAY_MS));

export function describeRepo(repo) {
    const ageDays = daysSince(repo.created_at);
    const lastPushDaysAgo = daysSince(repo.pushed_at);
    const warnings = [];
    if (repo.archived) warnings.push("archived, no longer maintained");
    if (hasSuspiciousStars(repo)) warnings.push("very few forks for its stars, which can mean bought stars");
    if (repo.size < 100) warnings.push("almost no code in the repo");
    if (lastPushDaysAgo > STALE_PUSH_DAYS) warnings.push(`no code pushed for ${lastPushDaysAgo} days`);

    return {
        stars: repo.stargazers_count,
        averageStarsPerDay: Math.round(repo.stargazers_count / Math.max(1, ageDays)),
        forks: repo.forks_count,
        ageDays,
        lastPushDaysAgo,
        license: repo.license?.spdx_id || "none",
        warnings: warnings.length ? warnings : undefined,
    };
}

/** One search covers every repo. GitHub allows far fewer requests without a token. */
async function lookUpRepos(names) {
    if (!names.length) return new Map();
    const repos = await searchRepos([...names.map((name) => `repo:${name}`), "fork:true"].join(" "));
    return new Map(repos.map((repo) => [repo.full_name.toLowerCase(), describeRepo(repo)]));
}

/** Hacker News posts of the last month that link to this page, or to anything inside this repo, or are this page. */
async function lookUpHackerNews(url, repoName) {
    const target = repoName ? `github.com/${repoName}` : normalizeUrl(url);
    const postId = target.match(/^news\.ycombinator\.com\/item\?id=(\d+)$/)?.[1];
    const params = new URLSearchParams(postId ? { tags: `story,story_${postId}` } : {
        query: target,
        restrictSearchableAttributes: "url",
        typoTolerance: "false",
        tags: "story",
        numericFilters: `created_at_i>${Math.floor((Date.now() - HN_WINDOW_DAYS * DAY_MS) / 1000)}`,
        hitsPerPage: "20",
    });
    try {
        const response = await fetchFresh(`https://hn.algolia.com/api/v1/search?${params}`, {
            signal: AbortSignal.timeout(HN_TIMEOUT_MS),
        });
        if (!response.ok) return undefined;
        const { hits = [] } = await response.json();
        const matches = hits.filter((hit) => {
            const link = normalizeUrl(hit.url);
            return postId || link === target || (repoName && link.startsWith(`${target}/`));
        });
        return {
            posts: matches.length,
            points: matches.reduce((total, hit) => total + (hit.points || 0), 0),
            comments: matches.reduce((total, hit) => total + (hit.num_comments || 0), 0),
        };
    } catch (error) {
        console.warn(`[verify] Hacker News lookup failed: ${error.message}`);
        return undefined;
    }
}

/** What GitHub and Hacker News say about each story, in the same order. */
export async function verifyStories(stories) {
    const names = stories.map((story) => getRepoName(story.url));
    const [repos, mentions] = await Promise.all([
        lookUpRepos([...new Set(names.filter(Boolean))]),
        Promise.all(stories.map((story, index) => lookUpHackerNews(story.url, names[index]))),
    ]);
    return stories.map((story, index) => ({
        github: names[index] ? repos.get(names[index]) || "lookup failed" : undefined,
        hackerNews: mentions[index] || "lookup failed",
    }));
}
