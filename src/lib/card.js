/**
 * The picture that goes out with a post, drawn by /api/card from the story's own facts. There are
 * two kinds: a 3D poster with a big headline, and a repo's README in a window.
 * Pure functions, shared by the app and the route.
 */

const MAX_TITLE_LENGTH = 90;
const MAX_SUBLINE_LENGTH = 60;
const MAX_DESCRIPTION_LENGTH = 150;
const MAX_DETAILS_LENGTH = 460;

/** Room for the headline and the line under it that the writer makes for the poster. */
export const HEADLINE_LIMIT = 28;
export const SUBLINE_LIMIT = 46;

export const CARD_SIZES = {
    poster: { width: 1080, height: 1350 },
    readme: { width: 1440, height: 1080 },
};

// Words that suit each 3D scene in src/assets/scenes
const SCENES = {
    lock: /\b(security|secure|vulnerabilit\w+|hack\w*|privacy|private|leak\w*|passwords?|malware|cyber\w*|safety|breach\w*)\b/i,
    easel: /\b(images?|videos?|photos?|design\w*|art|artists?|animat\w+|diffusion|figma|drawing|3d)\b/i,
    chip: /\b(gpus?|chips?|nvidia|models?|llms?|benchmarks?|inference|weights|tokens?|gpt\S*|gemini|qwen|llama|deepseek)\b/i,
    laptop: /\b(cod(?:e|ing|ex)|developers?|programm\w+|ide|terminal|cli|sdk|apis?|editor|copilot|cursor|software)\b/i,
    robot: /\b(agents?|agentic|assistants?|robots?|chatbots?|mcp|automat\w+)\b/i,
    toolbox: /\b(tools?|toolkit|open[- ]source|plugins?|library|framework|skills?|free)\b/i,
    megaphone: /\b(rais(?:e|es|ed)|funding|acquir\w+|announc\w+|ceo|reports?|says|lawsuit|workers|jobs|deal|billion|million)\b/i,
    rocket: /\b(launch\w*|releas\w+|introduc\w+|ships?|new|startups?|fast\w*)\b/i,
};

const SITE_NAMES = {
    "medium.com": "Medium",
    "towardsdatascience.com": "Towards Data Science",
    "dev.to": "DEV Community",
    "reddit.com": "Reddit",
    "news.ycombinator.com": "Hacker News",
    "producthunt.com": "Product Hunt",
    "huggingface.co": "Hugging Face",
    "github.com": "GitHub",
};

/** Authors on Medium can have their own subdomain, and a Google News link hides the real site. */
function getSiteName(host) {
    if (host === "news.google.com") return "";
    return SITE_NAMES[host] || (host.endsWith(".medium.com") ? "Medium" : host);
}

/** The card's font has no emoji. */
function clean(value) {
    return String(value ?? "")
        .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F\u20E3]/gu, "")
        .replace(/\s+/g, " ")
        .trim();
}

function shorten(text, maxLength) {
    if (text.length <= maxLength) return text;
    return `${text.slice(0, maxLength - 1).replace(/\s+\S*$/, "").replace(/[\s,.;:–-]+$/, "")}…`;
}

function parseUrl(value) {
    try {
        return new URL(value);
    } catch {
        return null;
    }
}

/** GitHub ends the description of every repo page with this. */
const cleanDescription = (value) => clean(value).replace(/\s*(?:- \S+\/\S+\s*)?Contribute to \S+ development by creating an account on GitHub\.?$/i, "");

function getRepo(url) {
    if (!url || !/^(www\.)?github\.com$/.test(url.hostname)) return null;
    const [owner, name] = url.pathname.split("/").filter(Boolean);
    return name ? { owner, name } : null;
}

/** Older posts have no card facts, so read their text. */
function getFacts(tweet) {
    if (tweet?.card) return tweet.card;
    const text = (typeof tweet === "string" ? tweet : tweet?.text) || "";
    return {
        title: text.split("\n").find((line) => line.trim() && !/^\s*(https?:|[#@])/.test(line)),
        url: text.match(/https?:\/\/\S+/)?.[0],
    };
}

/** Kinds of card a post can have, best first. */
export function listCardStyles(tweet) {
    const facts = getFacts(tweet);
    if (!getRepo(parseUrl(facts.url))) return ["poster"];
    // Without the README's text the window would be nearly empty.
    return facts.details ? ["readme", "poster"] : ["poster", "readme"];
}

/** "Name - what it does" and "News: more news" already are a headline and a line under it. */
function splitTitle(title) {
    const [, head, rest] = title.match(/^(.{3,40}?)(?:\s+[-–—|]\s+|:\s+)(.+)$/) || [];
    return head ? { headline: head, subline: rest } : { headline: title, subline: "" };
}

/** Address of a post's card. */
export function buildCardUrl(tweet, style = listCardStyles(tweet)[0]) {
    const facts = getFacts(tweet);
    const params = new URLSearchParams({ style });
    const set = (name, value) => value && params.set(name, value);
    set("title", shorten(clean(facts.title), MAX_TITLE_LENGTH));
    set("url", facts.url);
    set("stars", facts.stars);
    set("description", shorten(cleanDescription(facts.description), MAX_DESCRIPTION_LENGTH));
    if (style === "readme") {
        set("details", shorten(clean(facts.details), MAX_DETAILS_LENGTH));
        set("forks", facts.forks);
        set("license", facts.license);
    } else {
        set("headline", clean(facts.headline));
        set("subline", clean(facts.subline));
    }
    return `/api/card?${params}`;
}

function formatCount(value) {
    const count = Number(value);
    if (!Number.isFinite(count) || count <= 0) return "";
    // Round down, so the card never claims more than the repo has.
    return count < 1000 ? String(count) : `${Math.floor(count / 100) / 10}K`;
}

function pickScene(text) {
    const seed = [...text].reduce((sum, char) => sum + char.codePointAt(0), 0);
    const names = Object.keys(SCENES);
    const fitting = names.filter((name) => SCENES[name].test(text));
    const options = fitting.length ? fitting : ["robot", "rocket", "megaphone"];
    return options[seed % options.length];
}

/** What the card shows, from the query of its address. */
export function readCard(params) {
    const url = parseUrl(params.get("url"));
    const repo = getRepo(url);
    const get = (name, maxLength) => shorten(clean(params.get(name)), maxLength);
    const title = get("title", MAX_TITLE_LENGTH) || "AI news";
    const parts = repo ? { headline: repo.name, subline: "" } : splitTitle(title);
    const description = get("description", MAX_DESCRIPTION_LENGTH).replace(/^[\w.-]+\/[\w.-]+$/, ""); // A repo's own path adds nothing
    const license = get("license", 24);

    return {
        style: params.get("style") === "readme" && repo ? "readme" : "poster",
        scene: pickScene(`${title} ${description}`),
        headline: get("headline", MAX_TITLE_LENGTH) || parts.headline,
        subline: get("subline", MAX_SUBLINE_LENGTH) || shorten(parts.subline || (repo ? description : ""), MAX_SUBLINE_LENGTH),
        site: getSiteName(url?.hostname.replace(/^www\./, "") || ""),
        owner: repo?.owner || "",
        name: repo?.name || "",
        description,
        details: get("details", MAX_DETAILS_LENGTH),
        stars: formatCount(params.get("stars")),
        forks: formatCount(params.get("forks")),
        license: /^(none|NOASSERTION)$/i.test(license) ? "" : license,
    };
}
