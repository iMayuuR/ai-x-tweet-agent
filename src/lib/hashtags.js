/** Picks hashtags that people follow and that are true for the story. Pure functions. */

export const MAX_HASHTAGS = 4;

const TOPICS = [
    ["ClaudeCode", /\bclaude code\b/i],
    ["Claude", /\b(claude|anthropic)\b/i],
    ["ChatGPT", /\bchatgpt\b/i],
    ["OpenAI", /\b(openai|gpt-?\d\S*)\b/i],
    ["Gemini", /\bgemini\b/i],
    ["DeepSeek", /\bdeepseek\b/i],
    ["Qwen", /\bqwen\S*/i],
    ["Nvidia", /\bnvidia\b/i],
    ["MCP", /\bmcp\b/i],
    ["RAG", /\brag\b|\bretrieval[- ]augmented\b/i],
    ["AIAgents", /\b(agents?|agentic)\b/i],
    ["VibeCoding", /\b(vibe[- ]?cod\w*|coding (?:agents?|assistants?)|ai cod(?:ing|e)|claude code|codex|cursor|copilot)\b/i],
    ["LocalAI", /\b(offline|on-device|runs? locally|local (?:ai|llms?|models?))\b/i],
    ["SelfHosted", /\bself[- ]host\w*/i],
    ["AIVideo", /\b(video (?:generat\w*|models?|edit\w*)|text-to-video)\b/i],
    ["AIArt", /\b(image (?:generat\w*|models?)|text-to-image|diffusion)\b/i],
    ["VoiceAI", /\b(voice|speech|text-to-speech|tts)\b/i],
    ["Robotics", /\b(robot\w*|humanoids?)\b/i],
    ["CyberSecurity", /\b(security|vulnerabilit\w*|malware)\b/i],
    ["GameDev", /\bgame (?:dev\w*|engines?)\b/i],
    ["DevTools", /\b(developer tools?|devtools|cli|sdk|terminal)\b/i],
    ["Automation", /\b(automat\w*|workflows?)\b/i],
    ["LLM", /\b(llms?|language models?)\b/i],
];
const KNOWN_TAGS = new Map([...TOPICS.map(([tag]) => tag), "OpenSource", "GitHub", "AI"].map((tag) => [tag.toLowerCase(), tag]));

const storyText = (story) => `${story.title} ${story.description || ""} ${story.note || ""}`;

function isOnGitHub(story) {
    return /\/\/(www\.)?github\.com\//i.test(story.url);
}

/** Calling a closed product open source would be a false claim, so check that tag against the story. */
function isOpenSource(story) {
    return isOnGitHub(story)
        || /\/\/(www\.)?gitlab\.com\//i.test(story.url)
        || /open[\s-]?(source|weight)/i.test(storyText(story));
}

function matchTopics(story) {
    const text = storyText(story);
    return TOPICS.filter(([, pattern]) => pattern.test(text)).map(([tag]) => tag);
}

/** How many of today's trending stories are about each topic. Neither X nor Threads offers its trends for free. */
export function countTopics(stories) {
    const counts = {};
    for (const tag of stories.flatMap(matchTopics)) counts[tag] = (counts[tag] || 0) + 1;
    return counts;
}

/** A tag the writer made up must at least name something in the story. */
function isGrounded(tag, story) {
    const key = tag.toLowerCase();
    if (/^open_?source/.test(key)) return isOpenSource(story);
    if (key === "ai") return true;
    if (KNOWN_TAGS.has(key)) return key === "github" ? isOnGitHub(story) : matchTopics(story).includes(KNOWN_TAGS.get(key));
    const compact = `${storyText(story)} ${story.details || ""}`.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    return key.length >= 3 && compact.includes(key.replace(/_/g, ""));
}

/**
 * Best first. The first is the story's busiest topic today.
 * Then the writer's own tags, such as the product's name, then the story's other topics.
 */
export function pickHashtags(hashtags, story) {
    const topicCounts = story.topicCounts || {};
    const topics = matchTopics(story).sort((a, b) => (topicCounts[b] || 0) - (topicCounts[a] || 0));
    const written = (Array.isArray(hashtags) ? hashtags : [])
        .map((tag) => String(tag).replace(/[^\p{L}\p{N}_]/gu, ""))
        .filter((tag) => /\p{L}/u.test(tag) && tag.length <= 30 && isGrounded(tag, story))
        .slice(0, 2);
    const candidates = [
        topics[0], ...written, isOpenSource(story) && "OpenSource", ...topics.slice(1), "AI", isOnGitHub(story) && "GitHub",
    ].filter(Boolean);

    const unique = new Map();
    for (const tag of candidates) {
        const key = tag.toLowerCase();
        if (!unique.has(key)) unique.set(key, KNOWN_TAGS.get(key) || tag);
    }
    return [...unique.values()].slice(0, MAX_HASHTAGS);
}

/** Threads allows one topic. A name that nobody follows would hide the post, so take a popular one. */
export function pickThreadsTopic(hashtags) {
    return hashtags.find((tag) => KNOWN_TAGS.has(tag.toLowerCase()));
}
