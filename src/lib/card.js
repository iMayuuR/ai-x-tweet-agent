/**
 * The picture for posts whose link has no preview image: a card drawn by /api/card from the
 * story's own title and facts. Pure functions, shared by the app and the route.
 */

const MAX_TITLE_LENGTH = 110;
const MAX_DESCRIPTION_LENGTH = 150;

const ACCENTS = ["#38bdf8", "#a78bfa", "#34d399", "#fb923c", "#f472b6", "#facc15"];

const LOOKS = ["glow", "solid", "window"];

const SITE_NAMES = {
    "medium.com": "Medium",
    "towardsdatascience.com": "Towards Data Science",
    "dev.to": "DEV Community",
    "reddit.com": "Reddit",
    "news.ycombinator.com": "Hacker News",
    "producthunt.com": "Product Hunt",
    "huggingface.co": "Hugging Face",
};

/** Authors on Medium can have their own subdomain. */
function getSiteName(host) {
    return SITE_NAMES[host] || (host.endsWith(".medium.com") ? "Medium" : "AI news");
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

/** Address of the card for a saved post. Older posts have no card facts, so read their text. */
export function buildCardUrl(tweet) {
    const text = (typeof tweet === "string" ? tweet : tweet?.text) || "";
    const card = tweet?.card || {
        title: text.split("\n").find((line) => line.trim() && !/^\s*(https?:|[#@])/.test(line)),
        url: text.match(/https?:\/\/\S+/)?.[0],
    };
    const params = new URLSearchParams({ title: shorten(clean(card.title), MAX_TITLE_LENGTH) });
    const description = shorten(clean(card.description), MAX_DESCRIPTION_LENGTH);
    if (description) params.set("description", description);
    if (card.url) params.set("url", card.url);
    if (card.stars) params.set("stars", card.stars);
    return `/api/card?${params}`;
}

function formatStars(stars) {
    if (stars < 1000) return String(stars);
    // Round down, so the card never claims more stars than the repo has.
    return `${Math.floor(stars / 100) / 10}K`;
}

/** What the card shows, from the query of its address. */
export function readCard(params) {
    const url = parseUrl(params.get("url"));
    const host = url?.hostname.replace(/^www\./, "") || "";
    const [owner, repo] = host === "github.com" ? url.pathname.split("/").filter(Boolean) : [];
    const title = shorten(clean(repo || params.get("title")), MAX_TITLE_LENGTH) || "AI news";
    const stars = Number(params.get("stars"));
    const seed = [...title].reduce((sum, char) => sum + char.codePointAt(0), 0);

    return {
        title,
        label: repo ? owner : getSiteName(host),
        description: shorten(clean(params.get("description") || (repo ? params.get("title") : "")), MAX_DESCRIPTION_LENGTH)
            .replace(/^[\w.-]+\/[\w.-]+$/, ""), // A repo's own path adds nothing
        // A Google News link hides the real site.
        host: host === "news.google.com" ? "" : host,
        stars: Number.isFinite(stars) && stars > 0 ? formatStars(stars) : "",
        accent: ACCENTS[seed % ACCENTS.length],
        look: LOOKS[Math.floor(seed / ACCENTS.length) % LOOKS.length],
    };
}
