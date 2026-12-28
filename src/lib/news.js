import { readFeedImage, readFeedSummary } from "./feedImage.js";
import { fetchFresh, parseFeedDate, selectFreshItems } from "./freshness.js";
import { getBreakoutSignals } from "./trending.js";

const NEWS_TIMEOUT_MS = 10000;

/**
 * Calculate relative time string.
 */
function getTimeAgo(timestamp) {
    const now = Date.now();
    const time = timestamp > 20000000000 ? timestamp : timestamp * 1000;
    const seconds = Math.floor((now - time) / 1000);

    let interval = seconds / 3600;
    if (interval > 1) return `${Math.floor(interval)}h ago`;
    interval = seconds / 60;
    if (interval > 1) return `${Math.floor(interval)}m ago`;
    return `${Math.floor(seconds)}s ago`;
}

const TOOL_SIGNAL_KEYWORDS = [
    "tool",
    "agent",
    "assistant",
    "copilot",
    "model",
    "gpt",
    "llm",
    "workflow",
    "automation",
    "plugin",
    "extension",
    "app",
    "platform",
    "sdk",
    "api",
    "image",
    "video",
    "voice",
    "coding",
    "chatgpt",
    "claude",
    "gemini",
    "cursor",
    "perplexity",
    "midjourney",
    "runway",
    "suno",
    "elevenlabs",
    "copilot",
    "stable diffusion",
    // Deep AI tool discovery terms
    "mcp",
    "model context protocol",
    "browser",
    "chrome",
    "jules",
    "devin",
    "lovable",
    "bolt",
    "v0",
    "vercel",
    "replit",
    "langchain",
    "llamaindex",
    "crewai",
    "autogen",
    "langflow",
    "n8n",
    "make.com",
    "zapier",
    "bubble",
    "webflow",
    "figma",
    "notion",
    "linear",
    "raycast",
    "warp",
    "ghost",
    "obsidian",
    "logseq",
    "tana",
    "reflect",
    "mem",
    "fireflies",
    "otter",
    "descript",
    "pika",
    "kling",
    "hailuo",
    "luma",
    "sora",
    "veo",
    "udio",
    "stable audio",
    "playground",
    "ideogram",
    "recraft",
    "magnific",
    "topaz",
    "windsurf",
    "cascade",
    "aide",
    "cody",
    "tabnine",
    "codeium",
    "super maven",
    "cline",
    "aider",
    "gpt engineer",
    "swe agent",
    "openhands",
    "composio",
    "mindsdb",
    "dify",
    "coze",
    "botpress",
    "voiceflow",
    "relevance",
    "mem0",
    "letta",
    "langgraph",
    "langsmith",
    "tavily",
    "exa",
    "perplexity api",
    "serper",
    "fal",
    "replicate",
    "together",
    "anyscale",
    "fireworks",
    "groq",
    "deepgram",
    "assemblyai",
    "cartesia",
    "resemble",
    "playht",
    "heygen",
    "d-id",
    "hourone",
    "colossyan",
    "elai",
    "invideo",
    "pictory",
    "opencord",
    "taplio",
    "typeshare",
    "jasper",
    "copy.ai",
    "writesonic",
    "rytr",
    "jasper ai",
    "surfer seo",
    "frase",
    "jasper",
    "gamma",
    "beautiful.ai",
    "tome",
    "decktopus",
    "slidesai",
    "plus ai",
    "merlin",
    "harpa",
    "maxai",
    "monica",
    "sider",
    "voila",
    "arc",
    "zen",
    "opera",
    "sigma os",
    "perplexity assistant",
    "rabbit",
    "humane",
    "friend",
    "meta ai",
    "llama",
    "mistral",
    "mixtral",
    "qwen",
    "deepseek",
    "yi",
    "cohere",
    "command r",
    "jamba",
    "dbrx",
    "phi",
    "wizardlm",
];

const AI_CONTEXT_KEYWORDS = [
    "ai",
    "genai",
    "llm",
    "gpt",
    "chatgpt",
    "claude",
    "gemini",
    "copilot",
    "chatbot",
    "rag",
    "diffusion",
];

const TOOL_ACTIVITY_KEYWORDS = [
    "launch",
    "launched",
    "release",
    "released",
    "update",
    "updated",
    "new",
    "introducing",
    "ships",
    "shipping",
    "rollout",
    "beta",
    "feature",
    "upgrade",
    "show hn",
    "changelog",
    "integration",
    "plugin",
    "template",
    "open source",
];

const TOOL_UTILITY_KEYWORDS = [
    "builder",
    "creator",
    "automation",
    "workflow",
    "extension",
    "plugin",
    "assistant",
    "agent",
    "app",
    "sdk",
    "api",
    "repo",
];

const KNOWN_TOOL_BRANDS = [
    "chatgpt",
    "openai",
    "claude",
    "anthropic",
    "gemini",
    "google ai",
    "cursor",
    "perplexity",
    "midjourney",
    "runway",
    "suno",
    "elevenlabs",
    "copilot",
    "hugging face",
    "stability ai",
    "vercel ai",
    "bolt",
    "replit",
    // Deep AI tool brands
    "mcp",
    "model context protocol",
    "jules",
    "devin",
    "lovable",
    "v0",
    "windsurf",
    "cascade",
    "cline",
    "aider",
    "deepseek",
    "mistral",
    "cohere",
    "groq",
    "together ai",
    "fal",
    "replicate",
    "langchain",
    "crewai",
    "autogen",
    "composio",
    "dify",
    "coze",
    "heygen",
    "synthesia",
    "descript",
    "pika",
    "kling",
    "luma",
    "sora",
    "veo",
    "udio",
    "ideogram",
    "gamma",
    "notion ai",
    "lovable",
    "creatomate",
    "raycast",
    "warp",
    "arc",
    "merlin",
    "harpa",
    "monica",
    "swe agent",
    "openhands",
    "letta",
    "mem0",
    "tavily",
    "exa",
    "cody",
    "codeium",
    "tabnine",
    "super maven",
    "augment code",
    "poolside",
    "magic dev",
    "replit agent",
    "vercel v0",
    "bolt new",
    "lovable dev",
    "creatie",
    "tempo labs",
    "builder io",
    "figma ai",
    "canva ai",
    "jasper",
    "copy.ai",
    "writesonic",
];

const NEWSY_EXCLUSION_KEYWORDS = [
    "funding",
    "raised",
    "raises",
    "acquire",
    "acquisition",
    "lawsuit",
    "regulation",
    "policy",
    "government",
    "election",
    "stock",
    "earnings",
    "market",
    "valuation",
    "ipo",
    // Additional filters for generic AI news
    "opinion",
    "editorial",
    "analysis",
    "forecast",
    "prediction",
    "trends",
    "report",
    "survey",
    "study finds",
    "researchers find",
    "according to research",
    "experts say",
    "debate",
    "controversy",
    "ethics",
    "bias",
    "job loss",
    "replace human",
    "will ai",
    "future of ai",
    "rise of ai",
    "impact of ai",
    "ai is changing",
    "how ai is",
    "what ai means",
    "why ai",
    "can ai",
    "should we",
    "will we",
];

const GENERIC_AI_PATTERNS = [
    /ai (is|will|can|should|must|might|could|may|has|have|had)\b/i,
    /the (future|rise|dawn|age|era) of ai/i,
    /how (ai|artificial intelligence) (is|will|can|could)/i,
    /why (ai|artificial intelligence) (is|will|can|could)/i,
    /what (ai|artificial intelligence) (is|means|could|will)/i,
    /top \d+ (ai|best|must|essential)/i,
    /^\d+ (best|essential|must-have|top) /i,
    /roundup|weekly (round)?up|digest|newsletter/i,
];

// Keywords that identify genuine AI industry news (acquisitions, model releases, etc.)
const INDUSTRY_KEYWORDS = [
    "acquire", "acquisition", "acquired", "bought", "buys",
    "partnership", "partners with", "teams up with",
    "releases", "released", "launches", "launched", "ships",
    "gpt-", "gpt ", " o1", " o3", " o4", "claude", "gemini", "llama", "mistral", "deepseek",
    "openai", "anthropic", "google ai", "meta ai", "microsoft", "xai", "elon musk",
    "model", "new model", "next-gen", "breakthrough",
    "regulation", "regulators", "eu ai act", "ai act",
    "lawsuit", "sued", "suing", "court",
    "ipo", "going public", "valuation",
    "billion", "funding round", "investment",
    "ban", "banned", "blocked", "restricted",
    "ceo", "cto", "fired", "joined", "hired", "steps down", "resigns",
    "benchmark", "test results", "performance", "leaderboard",
];

// Brands that qualify a news headline as genuine AI industry news
const MAJOR_AI_BRANDS = [
    "openai", "anthropic", "google", "deepmind", "gemini", "bard",
    "microsoft", "copilot", "azure", "xai", "grok", "meta", "llama",
    "mistral", "cohere", "ai21", "stability ai", "stable diffusion",
    "deepseek", "moonshot", "qwen", "baichuan", "01.ai",
    "nvidia", "amd", "intel",
    "replit", "cursor", "perplexity", "runway", "midjourney", "suno", "elevenlabs",
    "claude", "chatgpt", "gpt", "dall-e", "whisper", "o1", "o3",
    "elon musk", "sam altman", "demis hassabis", "sundar pichai",
    "apple", "siri", "amazon", "alexa", "aws",
];

function isIndustryNews(title = "", source = "") {
    const t = (title || "").toLowerCase();
    if (!t || t.length < 15) return false;

    // Must contain a major AI brand
    const hasBrand = MAJOR_AI_BRANDS.some((b) => t.includes(b));
    if (!hasBrand) return false;

    // Must contain industry-specific action keywords
    const hasAction = INDUSTRY_KEYWORDS.some((kw) => t.includes(kw));
    if (!hasAction) return false;

    return true;
}

const COMMUNITY_RSS_SOURCES = [
    { source: "Medium-AITools", url: "https://medium.com/feed/tag/ai-tools", limit: 14 },
    { source: "Medium-GenAI", url: "https://medium.com/feed/tag/generative-ai", limit: 14 },
    { source: "Medium-AIAgents", url: "https://medium.com/feed/tag/ai-agents", limit: 12 },
    { source: "Medium-LLM", url: "https://medium.com/feed/tag/llm", limit: 12 },
    { source: "Medium-PromptEng", url: "https://medium.com/feed/tag/prompt-engineering", limit: 10 },
    { source: "Medium-AICoding", url: "https://medium.com/feed/tag/ai-coding", limit: 10 },
    { source: "Medium-MCP", url: "https://medium.com/feed/tag/mcp", limit: 10 },
    { source: "Devto-AI", url: "https://dev.to/feed/tag/ai", limit: 14 },
    { source: "Devto-ML", url: "https://dev.to/feed/tag/machine-learning", limit: 12 },
    { source: "Devto-GPT", url: "https://dev.to/feed/tag/gpt", limit: 10 },
    { source: "Devto-OpenSource", url: "https://dev.to/feed/tag/open-source", limit: 10 },
    { source: "Devto-AITools", url: "https://dev.to/feed/tag/aitools", limit: 10 },
    { source: "Devto-MCP", url: "https://dev.to/feed/tag/mcp", limit: 8 },
    { source: "Reddit-ChatGPT", url: "https://www.reddit.com/r/ChatGPT/.rss", limit: 18 },
    { source: "Reddit-AI", url: "https://www.reddit.com/r/ArtificialInteligence/.rss", limit: 18 },
    { source: "Reddit-LocalLLaMA", url: "https://www.reddit.com/r/LocalLLaMA/.rss", limit: 16 },
    { source: "Reddit-StableDiffusion", url: "https://www.reddit.com/r/StableDiffusion/.rss", limit: 16 },
    { source: "Reddit-Artificial", url: "https://www.reddit.com/r/technology/.rss", limit: 10 },
    { source: "Reddit-MachineLearning", url: "https://www.reddit.com/r/MachineLearning/.rss", limit: 12 },
    { source: "Reddit-AITools", url: "https://www.reddit.com/r/aitools/.rss", limit: 12 },
    { source: "Reddit-AIAgents", url: "https://www.reddit.com/r/AI_Agents/.rss", limit: 12 },
    { source: "Reddit-MCP", url: "https://www.reddit.com/r/mcp/.rss", limit: 10 },
    { source: "Reddit-ClaudeAI", url: "https://www.reddit.com/r/ClaudeAI/.rss", limit: 12 },
    { source: "Reddit-OpenAI", url: "https://www.reddit.com/r/OpenAI/.rss", limit: 12 },
    { source: "TowardsDataScience", url: "https://towardsdatascience.com/feed", limit: 12 },
    { source: "AnalyticsVidhya", url: "https://www.analyticsvidhya.com/blog/feed/", limit: 12 },
    { source: "OpenAI-News", url: "https://openai.com/news/rss.xml", limit: 12 },
    { source: "OpenAI-Research", url: "https://openai.com/research/rss.xml", limit: 10 },
    { source: "GoogleAI-Blog", url: "https://blog.google/technology/ai/rss/", limit: 12 },
    { source: "Anthropic-News", url: "https://www.anthropic.com/news/rss.xml", limit: 12 },
    { source: "Anthropic-Research", url: "https://www.anthropic.com/research/rss.xml", limit: 10 },
    { source: "HuggingFace-Blog", url: "https://huggingface.co/blog/rss.xml", limit: 10 },
    { source: "Mistral-Blog", url: "https://mistral.ai/news/feed/", limit: 10 },
    { source: "DeepSeek-Blog", url: "https://deepseek.com/blog/feed/", limit: 10 },
    { source: "Cohere-Blog", url: "https://cohere.com/blog/rss.xml", limit: 8 },
    { source: "AI21Labs-Blog", url: "https://www.ai21.com/blog/rss.xml", limit: 6 },
    { source: "Groq-Blog", url: "https://groq.com/blog/rss.xml", limit: 8 },
    { source: "Pinecone-Blog", url: "https://www.pinecone.io/blog/rss.xml", limit: 6 },
    { source: "LangChain-Blog", url: "https://blog.langchain.com/rss.xml", limit: 8 },
    { source: "Weaviate-Blog", url: "https://weaviate.io/blog/rss.xml", limit: 6 },
    { source: "MIT-News", url: "https://news.mit.edu/rss/feed/topic/artificial-intelligence", limit: 8 },
    { source: "Wired-AI", url: "https://www.wired.com/feed/tag/ai/latest/rss", limit: 10 },
    { source: "TechCrunch-AI", url: "https://techcrunch.com/category/artificial-intelligence/feed/", limit: 10 },
    { source: "VentureBeat-AI", url: "https://venturebeat.com/category/ai/feed/", limit: 10 },
    { source: "TheVerge-AI", url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", limit: 10 },
    { source: "ArsTechnica-AI", url: "https://feeds.arstechnica.com/arstechnica/ai", limit: 8 },
];

const MIN_TODAY_ITEMS = 15;

// Show HN covers every topic, so its posts must name AI themselves.
const AI_TOPIC_RE = /\b(ai|a\.i\.|genai|llms?|gpt\S*|chatgpt|claude|codex|gemini|copilot|openai|anthropic|mistral|deepseek|qwen|llama|gemma|mcp|rag|agents?|agentic|chatbots?|diffusion|machine learning|neural|(frontier|language|vision|reasoning|local|open) models?)\b/i;

function isRelevantNews({ title, source }) {
    if (source === "HackerNews" && !AI_TOPIC_RE.test(title || "")) return false;
    return isToolSignalTitle(title, source) || isIndustryNews(title, source);
}

function isToolSignalTitle(title, source = "") {
    const normalized = (title || "").toLowerCase();
    if (!normalized) return false;

    if (NEWSY_EXCLUSION_KEYWORDS.some((keyword) => normalized.includes(keyword))) {
        return false;
    }

    // Reject generic AI opinion/trend pieces
    if (GENERIC_AI_PATTERNS.some((pattern) => pattern.test(normalized))) {
        return false;
    }

    // Reject very short or very long titles (likely not tool signals)
    if (normalized.length < 15 || normalized.length > 300) {
        // But allow GitHub repo names which can be short
        const isGitHub = (source || "").toLowerCase().includes("github");
        if (!isGitHub || normalized.length < 5) return false;
    }

    const containsKeyword = (keyword) => {
        if (!keyword) return false;
        if (keyword.length <= 3 || keyword === "ai" || keyword === "mcp") {
            return new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(normalized);
        }
        return normalized.includes(keyword);
    };

    const hasKnownBrand = KNOWN_TOOL_BRANDS.some(containsKeyword);
    const hasAiContext = AI_CONTEXT_KEYWORDS.some(containsKeyword);
    const hasToolKeyword = TOOL_SIGNAL_KEYWORDS.some(containsKeyword);
    const hasActivityKeyword = TOOL_ACTIVITY_KEYWORDS.some(containsKeyword);
    const hasUtilityKeyword = TOOL_UTILITY_KEYWORDS.some(containsKeyword);
    const sourceNormalized = (source || "").toLowerCase();
    const toolHeavySource = /producthunt|github|hackernews|devto|medium|reddit|towards|analytics|openai|googleai|anthropic|venturebeat|verge|arstechnica/.test(
        sourceNormalized
    );

    // Strong signal: known tool brand with activity or tool keywords
    if (hasKnownBrand && (hasActivityKeyword || hasToolKeyword || hasUtilityKeyword || hasAiContext)) {
        return true;
    }

    // Tool-specific combination: tool keyword + activity
    if (hasToolKeyword && (hasActivityKeyword || hasUtilityKeyword)) {
        return true;
    }

    // From tool-heavy source: activity keyword + ai context is good enough
    if (toolHeavySource && hasActivityKeyword && hasAiContext) {
        return true;
    }

    // New: if from ProductHunt/HackerNews/GitHub with specific tool name pattern
    if (toolHeavySource && hasActivityKeyword && normalized.length > 20) {
        // Check for specific tool/project name pattern (e.g., "Name - description")
        const hasProjectNamePattern = /^[a-z0-9][\w\s.-]{3,40}[-–:|]\s*.+/i.test(normalized);
        if (hasProjectNamePattern) return true;
    }

    // Catch MCP servers, Chrome extensions, and specialized AI tools by name
    if (hasToolKeyword && normalized.length > 20 && (hasActivityKeyword || hasUtilityKeyword || toolHeavySource)) {
        return true;
    }

    return false;
}

function sanitizeFeedText(value = "") {
    return value
        .replace("<![CDATA[", "")
        .replace("]]>", "")
        .replace(/<[^>]+>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, "\"")
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, " ")
        .trim();
}

function parseRssItems(rssText) {
    return rssText.match(/<item>[\s\S]*?<\/item>/g) || [];
}

function parseAtomEntries(feedText) {
    return feedText.match(/<entry[\s\S]*?<\/entry>/g) || [];
}

function parseRssField(item, tag) {
    const match = item.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i"));
    return match ? match[1] : "";
}

function parseAtomLink(entry) {
    const selfClosing = entry.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    if (selfClosing) return selfClosing[1];
    const block = entry.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    if (block) {
        const href = block[1].match(/href=["']([^"']+)["']/i);
        if (href) return href[1];
    }
    return "";
}

/**
 * Fetch Show HN stories that often contain tool launches.
 */
async function fetchHackerNews(limit = 25, signal) {
    try {
        const topRes = await fetchFresh("https://hacker-news.firebaseio.com/v0/showstories.json", { signal });
        const topIds = await topRes.json();
        const slice = topIds.slice(0, limit);

        const items = await Promise.all(
            slice.map((id) =>
                fetchFresh(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, { signal }).then((response) => response.json())
            )
        );

        return items
            .filter((item) => item && !item.deleted && !item.dead)
            .map((item) => ({
                title: item.title,
                url: item.url || `https://news.ycombinator.com/item?id=${item.id}`,
                source: "HackerNews",
                timeAgo: getTimeAgo(item.time),
                timestamp: item.time,
            }));
    } catch (error) {
        console.error("HackerNews fetch error:", error);
        return [];
    }
}

/**
 * Google News fallback if direct tool sources are sparse.
 */
async function fetchGoogleNewsFallback(limit = 20, signal) {
    try {
        const query = "new AI tool launched OR AI tool update OR Show HN AI tool";
        const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}+when:1d&hl=en-US&gl=US&ceid=US:en`;
        const response = await fetchFresh(url, { signal });
        if (!response.ok) return [];

        const text = await response.text();
        const items = parseRssItems(text);

        return items.slice(0, limit).map((item) => {
            const title = parseRssField(item, "title")
                .replace(" - Google News", "")
                .replace("<![CDATA[", "")
                .replace("]]>", "")
                .trim();
            const link = parseRssField(item, "link").trim();
            const timestamp = parseFeedDate(parseRssField(item, "pubDate"));

            return {
                title,
                url: link || "#",
                source: "GoogleNewsFallback",
                timeAgo: getTimeAgo(timestamp),
                timestamp,
            };
        });
    } catch (error) {
        console.error("Google News fallback fetch error:", error);
        return [];
    }
}

function newestFirst(items) {
    return items.sort((a, b) => b.timestamp - a.timestamp);
}

async function fetchCommunityRssToolSignals(signal) {
    const feeds = await Promise.all(
        COMMUNITY_RSS_SOURCES.map(async ({ source, url, limit }) => {
            try {
                const response = await fetchFresh(url, {
                    signal,
                    headers: {
                        "User-Agent": "ai-x-tweet-agent/1.0",
                        Accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8",
                    },
                });
                if (!response.ok) return [];

                const text = await response.text();
                const rssItems = parseRssItems(text);
                const atomEntries = parseAtomEntries(text);

                if (rssItems.length > 0) {
                    return newestFirst(rssItems.map((item) => {
                        const title = sanitizeFeedText(parseRssField(item, "title"));
                        const link = sanitizeFeedText(parseRssField(item, "link"));
                        const timestamp = parseFeedDate(parseRssField(item, "pubDate") || parseRssField(item, "dc:date"));

                        return {
                            title,
                            url: link || "#",
                            source,
                            timeAgo: timestamp ? getTimeAgo(timestamp) : "unknown",
                            timestamp,
                            feedImage: readFeedImage(item),
                            feedSummary: readFeedSummary(item),
                        };
                    })).slice(0, limit);
                }

                return newestFirst(atomEntries.map((entry) => {
                    const title = sanitizeFeedText(parseRssField(entry, "title"));
                    const link = sanitizeFeedText(parseAtomLink(entry));
                    // "updated" moves whenever an old post is edited, so it is only a last resort.
                    const timestamp = parseFeedDate(parseRssField(entry, "published") || parseRssField(entry, "updated"));

                    return {
                        title,
                        url: link || "#",
                        source,
                        timeAgo: timestamp ? getTimeAgo(timestamp) : "unknown",
                        timestamp,
                        feedImage: readFeedImage(entry),
                        feedSummary: readFeedSummary(entry),
                    };
                })).slice(0, limit);
            } catch (error) {
                console.error(`Community source fetch error (${source}):`, error);
                return [];
            }
        })
    );

    return feeds.flat();
}

function diversifyBySource(items = []) {
    const caps = {
        HackerNews: 10,
        "Devto-AI": 8,
        "Devto-ML": 7,
        "Devto-GPT": 5,
        "Devto-OpenSource": 5,
        "Devto-AITools": 8,
        "Devto-MCP": 6,
        "Medium-AITools": 7,
        "Medium-GenAI": 7,
        "Medium-AIAgents": 7,
        "Medium-LLM": 6,
        "Medium-PromptEng": 5,
        "Medium-AICoding": 5,
        "Medium-MCP": 6,
        "Reddit-AI": 7,
        "Reddit-ChatGPT": 7,
        "Reddit-LocalLLaMA": 7,
        "Reddit-StableDiffusion": 7,
        "Reddit-MachineLearning": 5,
        "Reddit-Artificial": 5,
        "Reddit-AITools": 8,
        "Reddit-AIAgents": 8,
        "Reddit-MCP": 6,
        "Reddit-ClaudeAI": 6,
        "Reddit-OpenAI": 6,
        TowardsDataScience: 6,
        AnalyticsVidhya: 6,
        "OpenAI-News": 6,
        "GoogleAI-Blog": 6,
        "Anthropic-News": 6,
        "HuggingFace-Blog": 5,
        "Mistral-Blog": 5,
        "DeepSeek-Blog": 5,
        "MIT-News": 5,
        "Wired-AI": 5,
        "TechCrunch-AI": 5,
        "VentureBeat-AI": 6,
        "TheVerge-AI": 5,
        "ArsTechnica-AI": 5,
        GoogleNewsFallback: 8,
    };

    const picked = [];
    const counts = {};

    for (const item of items) {
        if (item.trending) {
            picked.push(item);
            continue;
        }
        const source = item.source || "Unknown";
        const cap = caps[source] || 6;
        const current = counts[source] || 0;
        if (current >= cap) continue;
        picked.push(item);
        counts[source] = current + 1;
    }

    return picked;
}

// Labs and the tech press lead: their news is what people share.
const SOURCE_WEIGHTS = {
    HackerNews: 92,
    "Reddit-LocalLLaMA": 88,
    "Reddit-ChatGPT": 86,
    "Reddit-StableDiffusion": 86,
    "Reddit-AI": 82,
    "Reddit-AITools": 88,
    "Reddit-AIAgents": 88,
    "Reddit-MCP": 90,
    "Reddit-ClaudeAI": 82,
    "Reddit-OpenAI": 82,
    "Reddit-MachineLearning": 78,
    "Medium-AITools": 84,
    "Medium-AIAgents": 84,
    "Medium-LLM": 82,
    "Medium-GenAI": 80,
    "Medium-MCP": 86,
    "Medium-AICoding": 82,
    "Devto-AI": 80,
    "Devto-ML": 78,
    "Devto-AITools": 84,
    "Devto-MCP": 86,
    "Devto-GPT": 76,
    "OpenAI-News": 100,
    "GoogleAI-Blog": 98,
    "Anthropic-News": 100,
    "Mistral-Blog": 96,
    "DeepSeek-Blog": 98,
    "HuggingFace-Blog": 88,
    TowardsDataScience: 68,
    AnalyticsVidhya: 66,
    "VentureBeat-AI": 86,
    "TheVerge-AI": 90,
    "TechCrunch-AI": 90,
    "ArsTechnica-AI": 86,
    GoogleNewsFallback: 40,
};

/**
 * Return today's AI launches and news, best first, without stories covered in `usedTexts`.
 * Returns an empty array if nothing recent was found - the caller should handle this.
 */
export async function getTrendingNews({ usedTexts = [] } = {}) {
    // Shared by these requests, so one slow source can't use up the time Gemini needs.
    const signal = AbortSignal.timeout(NEWS_TIMEOUT_MS);
    const [breakouts, hackerNews, communitySignals] = await Promise.all([
        getBreakoutSignals(),
        fetchHackerNews(25, signal),
        fetchCommunityRssToolSignals(signal),
    ]);

    const allItems = [
        ...breakouts,
        ...hackerNews,
        ...communitySignals,
    ];

    const select = (items) =>
        selectFreshItems(items, {
            usedTexts,
            isRelevant: isRelevantNews,
            sourceWeight: (source) => SOURCE_WEIGHTS[source] || 50,
        });

    let selected = select(allItems);
    const dayAgo = Date.now() / 1000 - 86400;
    if (selected.filter((item) => item.timestamp >= dayAgo).length < MIN_TODAY_ITEMS) {
        // A quiet day: ask Google News for the last 24h before settling for older stories.
        selected = select([...allItems, ...(await fetchGoogleNewsFallback(20, signal))]);
    }

    return diversifyBySource(selected).slice(0, 50);
}
