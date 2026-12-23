/**
 * Breakout AI signals: things that are blowing up right now, not things that are merely popular.
 *
 * Every item has the usual signal fields (title, url, source, timeAgo, timestamp) plus:
 *   trending: true   the item already passed its own freshness and quality checks
 *   heat             stars or points gained per day (not set for launches, which arrive ranked)
 *   note             why it is hot, for the model's eyes only (never part of the title)
 */

const DAY = 86400;
const REPO_WINDOW_DAYS = 7;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_REPOS = 12;
const MAX_STORIES = 6;
const MAX_LAUNCHES = 6;
const MAX_REPOS_PER_THEME = 2;

const AI_RE =
    /\b(ai|a\.i\.|agi|genai|llms?|gpt|chatgpt|openai|anthropic|claude|codex|gemini|gemma|copilot|deepseek|mistral|qwen|llama|ollama|grok|kimi|cursor|agents?|agentic|mcp|rag|chatbots?|machine learning|deep learning|neural|transformers?|diffusion|text-to-(?:speech|image|video)|tts|hugging ?face|computer[- ]use)\b/i;

// Content that would embarrass the account, or lists and guides that are not a launch.
const BLOCKED_RE =
    /\b(nsfw|uncensored|hentai|waifu|futa|porn|nudes?|undress|nudif(?:y|ier)|deepfake|girlfriend|adult|jailbreaks?|cracked|keygen|aimbot|cheats?|airdrop|resell(?:er|ing)?|awesome|curated|interview|handbook|cheat[- ]?sheet|pentest\w*|penetration|red team|stealth)\b|中转|卡网|破解/i;

const ALTERNATIVE_RE = /\balternatives? (?:to|for) (?:the )?(?:(?:OpenAI|ChatGPT|Anthropic|Google|Microsoft|Meta)(?:['’]s)? )?([A-Z][\w.]*\w)/;

function timeAgo(timestamp) {
    const minutes = Math.max(1, Math.floor((Date.now() / 1000 - timestamp) / 60));
    return minutes >= 60 ? `${Math.floor(minutes / 60)}h ago` : `${minutes}m ago`;
}

/** Mostly non-Latin descriptions make poor English tweets when a backup tweet quotes them. */
function isMostlyLatin(text = "") {
    const letters = text.match(/\p{L}/gu) || [];
    const latin = text.match(/\p{Script=Latin}/gu) || [];
    return letters.length > 0 && latin.length / letters.length >= 0.85;
}

function decodeHtml(value = "") {
    return value
        .replace(/<[^>]+>/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, "\"")
        .replace(/&#0?39;|&#x27;/gi, "'")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim();
}

export function isAiText(text = "") {
    return AI_RE.test(text.replace(/_/g, " "));
}

/** Bought stars are common on brand-new AI repos. Real launches also collect forks. */
export function hasSuspiciousStars(repo) {
    return repo.stargazers_count >= 100 && repo.forks_count / repo.stargazers_count < 0.02;
}

export function isCredibleRepo(repo) {
    const text = `${repo.name} ${repo.description || ""} ${(repo.topics || []).join(" ")}`.replace(/[-_]/g, " ");
    if (!repo.description || BLOCKED_RE.test(text)) return false;
    if (!isMostlyLatin(repo.description)) return false;
    if (repo.fork || repo.archived || repo.size < 100) return false;
    return !hasSuspiciousStars(repo);
}

/** "Open source alternative to OpenAI Skydive" -> "Skydive" */
export function getClonedProduct(description = "") {
    return description.match(ALTERNATIVE_RE)?.[1] || null;
}

export async function searchRepos(query) {
    const headers = {
        "User-Agent": "ai-x-tweet-agent/1.0",
        Accept: "application/vnd.github+json",
    };
    // Optional: raises GitHub's search limit from 10 to 30 requests a minute.
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

    try {
        const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=50`;
        const response = await fetch(url, {
            cache: "no-store",
            headers,
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
            console.error(`GitHub search failed (${response.status}): ${query}`);
            return [];
        }
        const data = await response.json();
        return Array.isArray(data?.items) ? data.items : [];
    } catch (error) {
        console.error("GitHub search error:", error);
        return [];
    }
}

/**
 * Rank new repos by stars per day. When several repos copy the same product, that product is
 * the news: its best clones go first, and the rest are dropped so they don't fill the batch.
 */
export function rankNewRepos(repos, now = Date.now() / 1000) {
    const unique = [...new Map(repos.map((repo) => [repo.full_name, repo])).values()];

    const cloneCounts = {};
    for (const repo of unique) {
        const product = getClonedProduct(repo.description || "");
        if (product) cloneCounts[product] = (cloneCounts[product] || 0) + 1;
    }

    const items = unique
        .filter((repo) => isCredibleRepo(repo))
        .filter((repo) => isAiText(`${repo.name} ${repo.description} ${(repo.topics || []).join(" ")}`))
        .map((repo) => {
            const timestamp = Math.floor(new Date(repo.created_at).getTime() / 1000);
            const ageDays = Math.max(0.5, (now - timestamp) / DAY);
            const product = getClonedProduct(repo.description);
            const isWave = product && cloneCounts[product] >= 3;
            const notes = [`${repo.stargazers_count} stars in ${Math.max(1, Math.ceil(ageDays))} day(s)`];
            if (isWave) {
                notes.push(`one of ${cloneCounts[product]}+ open-source alternatives to ${product} that appeared this week`);
            } else if (product) {
                notes.push(`open-source alternative to ${product}`);
            }

            return {
                title: `${repo.name} - ${repo.description}`,
                url: repo.html_url,
                source: "GitHub-Breakout",
                timeAgo: timeAgo(timestamp),
                timestamp,
                stars: repo.stargazers_count,
                heat: Math.round(repo.stargazers_count / ageDays),
                trending: true,
                note: notes.join("; "),
                theme: isWave ? product : null,
            };
        })
        .sort((a, b) => Boolean(b.theme) - Boolean(a.theme) || b.heat - a.heat);

    const themeCounts = {};
    return items.filter((item) => {
        if (!item.theme) return true;
        themeCounts[item.theme] = (themeCounts[item.theme] || 0) + 1;
        return themeCounts[item.theme] <= MAX_REPOS_PER_THEME;
    });
}

async function fetchNewBreakoutRepos() {
    const since = new Date(Date.now() - REPO_WINDOW_DAYS * DAY * 1000).toISOString().split("T")[0];
    const results = await Promise.all([
        searchRepos(`"open source alternative" in:description created:>=${since} stars:>=10`),
        searchRepos(`ai in:name,description,topics created:>=${since} stars:>=50`),
        searchRepos(`agent in:name,description,topics created:>=${since} stars:>=50`),
        searchRepos(`llm in:name,description,topics created:>=${since} stars:>=50`),
        searchRepos(`mcp in:name,description,topics created:>=${since} stars:>=30`),
    ]);
    return rankNewRepos(results.flat());
}

/**
 * GitHub's trending page also catches older repos that suddenly take off. Repos that trend
 * every day because they are huge are skipped: today's stars must be a real share of the total.
 */
export function parseTrendingPage(html = "", now = Date.now() / 1000) {
    const rows = html.match(/<article[^>]*Box-row[\s\S]*?<\/article>/g) || [];
    const toNumber = (value) => Number((value || "0").replace(/,/g, ""));

    return rows.flatMap((row) => {
        const path = row.match(/<h2[\s\S]*?href="\/([^"/]+\/[^"/]+)"/)?.[1];
        const description = decodeHtml(row.match(/<p\b[^>]*>([\s\S]*?)<\/p>/)?.[1]);
        const total = toNumber(row.match(/\/stargazers"[^>]*>[\s\S]*?<\/svg>\s*([\d,]+)/)?.[1]);
        const today = toNumber(row.match(/([\d,]+)\s+stars? today/)?.[1]);
        if (!path || !description || !total) return [];

        const name = path.split("/")[1];
        const text = `${name} ${description}`.replace(/[-_]/g, " ");
        if (today < 100 || today / total < 0.05) return [];
        if (!isAiText(text) || BLOCKED_RE.test(text) || !isMostlyLatin(description)) return [];

        return [{
            title: `${name} - ${description}`,
            url: `https://github.com/${path}`,
            source: "GitHub-Breakout",
            timeAgo: "1h ago",
            timestamp: Math.floor(now),
            stars: total,
            heat: today,
            trending: true,
            note: `${today} new stars today, ${total} in total`,
        }];
    });
}

async function fetchTrendingPage() {
    try {
        const response = await fetch("https://github.com/trending?since=daily", {
            cache: "no-store",
            headers: { "User-Agent": "ai-x-tweet-agent/1.0", Accept: "text/html" },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) return [];
        return parseTrendingPage(await response.text());
    } catch (error) {
        console.error("GitHub trending page error:", error);
        return [];
    }
}

/** AI stories people are voting up on the Hacker News front page right now. */
export function rankFrontPage(hits = [], now = Date.now() / 1000) {
    return hits
        .filter((hit) => hit.title && hit.points >= 40 && isAiText(hit.title) && !BLOCKED_RE.test(hit.title))
        .filter((hit) => !/^(ask|tell) hn/i.test(hit.title))
        .filter((hit) => now - hit.created_at_i <= 3 * DAY)
        .map((hit) => ({
            title: hit.title,
            url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
            source: "HackerNews-Front",
            timeAgo: timeAgo(hit.created_at_i),
            timestamp: hit.created_at_i,
            heat: Math.round(hit.points / Math.max(0.25, (now - hit.created_at_i) / DAY)),
            trending: true,
            note: `${hit.points} points and ${hit.num_comments || 0} comments on Hacker News`,
        }))
        .sort((a, b) => b.heat - a.heat);
}

async function fetchFrontPage() {
    try {
        const response = await fetch("https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=60", {
            cache: "no-store",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) return [];
        const data = await response.json();
        return rankFrontPage(data?.hits);
    } catch (error) {
        console.error("Hacker News front page error:", error);
        return [];
    }
}

/**
 * Product Hunt's feed lists the products featured in the last day or two, best first. Its
 * <published> is when the maker drafted the post, often weeks before launch, so the feed's own
 * date is used instead.
 */
export function parseLaunches(xml = "", now = Date.now() / 1000) {
    const [head, ...entries] = xml.split("<entry>");
    const feedDate = new Date(head.match(/<updated>([^<]+)/)?.[1] || "").getTime() / 1000;
    if (!feedDate || now - feedDate > 3 * DAY) return [];

    return entries.flatMap((entry) => {
        const name = decodeHtml(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
        const content = (entry.match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1] || "")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&amp;/g, "&");
        const tagline = decodeHtml(content.match(/<p>([\s\S]*?)<\/p>/)?.[1]);
        const url = entry.match(/<link[^>]*href="([^"]+)"/)?.[1];
        const title = `${name} - ${tagline}`;
        if (!name || !tagline || !url || !isAiText(title) || BLOCKED_RE.test(title)) return [];

        return [{
            title,
            url,
            source: "ProductHunt",
            timeAgo: timeAgo(feedDate),
            timestamp: Math.floor(feedDate),
            trending: true,
            note: "new launch, featured in the last two days",
        }];
    });
}

async function fetchLaunches() {
    try {
        const response = await fetch("https://www.producthunt.com/feed", {
            cache: "no-store",
            headers: { "User-Agent": "ai-x-tweet-agent/1.0", Accept: "application/atom+xml, application/xml;q=0.9" },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) return [];
        return parseLaunches(await response.text());
    } catch (error) {
        console.error("Product Hunt feed error:", error);
        return [];
    }
}

/** Hottest first, taking turns between sources so none can crowd out the others. */
export function mergeBreakouts(repos, stories, launches) {
    const topRepos = [...new Map(repos.map((item) => [item.url.toLowerCase(), item])).values()].slice(0, MAX_REPOS);
    const topStories = stories
        .filter((story) => !topRepos.some((repo) => repo.url.toLowerCase() === story.url.toLowerCase()))
        .slice(0, MAX_STORIES);

    const topLaunches = launches.slice(0, MAX_LAUNCHES);

    const merged = [];
    while (topRepos.length || topStories.length || topLaunches.length) {
        merged.push(...topRepos.splice(0, 2), ...topStories.splice(0, 1), ...topLaunches.splice(0, 1));
    }
    return merged;
}

export async function getBreakoutSignals() {
    const [newRepos, pageRepos, stories, launches] = await Promise.all([
        fetchNewBreakoutRepos(),
        fetchTrendingPage(),
        fetchFrontPage(),
        fetchLaunches(),
    ]);
    const waves = newRepos.filter((repo) => repo.theme);
    const others = [...newRepos.filter((repo) => !repo.theme), ...pageRepos].sort((a, b) => b.heat - a.heat);
    return mergeBreakouts([...waves, ...others], stories, launches);
}
