/**
 * Keeps posts from looking alike. Code, not the model, gives every story its own format and
 * emoji, and avoids the ones used in recent batches. Pure functions; `random` can be replaced in tests.
 */

const hasDetails = (story) => (story.details || story.description || "").length >= 200;
const hasNumber = (story) => Boolean(story.stars) || /\d{2,}/.test(`${story.title} ${story.description}`);
const isProject = (story) => Boolean(story.stars) || /\/\/(www\.)?github\.com\//i.test(story.url);

// Shapes seen in widely shared posts by AI creators. `fits` limits a format to stories with the facts for it.
export const THREADS_FORMATS = {
    news: { guide: "Plain news. Say who did what in the first sentence, then short dry facts, then why it matters to a normal person. 200-380 characters." },
    builder: { fits: isProject, guide: "The maker's story. Open on what somebody built or gave away, then what it does, then the detail that is hard to believe. 200-380 characters." },
    yours: { guide: "Speak to the reader. The first sentence starts with You or Your and names something they own, pay for or do every week. Then what changes. 180-350 characters." },
    short: { guide: "Two or three sentences in one paragraph, like a text to a friend. One idea, dry last line. 90-190 characters." },
    inside: { fits: hasDetails, guide: "One line on what it is, then 3 or 4 short lines starting with → for what is inside, then one closing line. 220-380 characters." },
    number: { fits: hasNumber, guide: "The first line is only the most surprising number from the story and what it counts. Explain it below. 150-350 characters." },
    swap: { guide: "Old way against new way. First how people do this today, then how this does it. No opinion until the last line. 180-350 characters." },
    scene: { guide: "Open in the middle of a small everyday scene with the problem, in the present tense and about 'you'. Then introduce the fix by name. 220-380 characters." },
    catch: { fits: hasDetails, guide: "What it does well in two sentences, then a line starting 'The catch:' with a limit or requirement the story states. If it states none, end on who it is for. 180-350 characters." },
    steps: { fits: (story) => isProject(story) && hasDetails(story), guide: "What you get, then 2 or 3 numbered steps the story itself describes, each on its own line. 200-380 characters." },
    question: { guide: "Tell the story in two short paragraphs, then end on one specific question that readers can answer from their own work. 180-350 characters." },
    reaction: { guide: "Open with a reaction of 2 to 6 words that could only fit this story, then what happened and the best detail. 150-320 characters." },
};

export const X_FORMATS = {
    launch: { guide: "Announcement. Line 1: name and what it just did. Then 2 or 3 lines, one fact each." },
    number: { fits: hasNumber, guide: "Line 1 leads with the strongest number in the story. Then what it is and why the number matters." },
    list: { fits: hasDetails, guide: "Line 1 says what it is. Then 3 lines starting with →, at most 6 words each." },
    swap: { guide: "Line 1: the old way. Line 2: the new way. Line 3: the name and what it costs or needs, if the story says." },
    cannow: { guide: "Line 1 starts with what people can do from today. Then how, then the detail that surprises." },
    oneliner: { guide: "One bold sentence, a line break, then one sentence that proves it." },
    greentext: { fits: hasDetails, guide: "3 to 5 very short lines starting with > that tell what happened in order. The last one is the punchline." },
    specs: { fits: hasDetails, guide: "Line 1 names it. Then 3 lines of 'label: value', such as 'Runs on: a laptop', only with facts from the story." },
    builder: { fits: isProject, guide: "Line 1: somebody built or open-sourced it. Then what it does and the detail that is hard to believe." },
};

// Left out on purpose: 🚀 🔥 ✨ 🤯 👇 👀 🚨 💡, which everyone uses.
const EMOJI_THEMES = [
    [/\b(video|film|movie|camera|youtube)\b/i, ["🎬", "🎥", "📽️", "🍿", "🎞️", "📹"]],
    [/\b(image|photo|design|art|diffusion|draw\w*|figma)\b/i, ["🎨", "🖌️", "🖼️", "📸", "🪞", "🌈"]],
    [/\b(voice|audio|speech|music|sound|podcast)\b/i, ["🎙️", "🎧", "🔊", "🎵", "📻", "🎚️"]],
    [/\b(robot\w*|drones?|hardware|chips?|gpus?|nvidia)\b/i, ["🦾", "🤖", "🔩", "🏭", "🔌", "🎛️"]],
    [/\b(secur\w*|privacy|private|leak\w*|hack\w*|vulnerab\w*|encrypt\w*)\b/i, ["🔐", "🛡️", "🕵️", "🧱", "🚪", "🗝️"]],
    [/\b(local\w*|offline|laptop|on-device|self-host\w*)\b/i, ["💻", "🏠", "🔋", "🏕️", "🧳", "🛖"]],
    [/\b(memory|knowledge|search|rag|docs?|documents?|notes?|pdfs?)\b/i, ["🧠", "📚", "🗂️", "🔎", "🐘", "🗃️"]],
    [/\b(agents?|agentic|automat\w*|workflows?|mcp)\b/i, ["🕹️", "🐙", "🪄", "🧑‍🍳", "🐝", "🎻", "🧭", "🦑"]],
    [/\b(cod(?:e|ing)|developers?|terminal|cli|sdk|programming|bugs?)\b/i, ["🧑‍💻", "⌨️", "🛠️", "🧰", "🪛", "🐛", "🧵"]],
    [/\b(free|price|pricing|cost|cheap\w*|funding|billion|million|raises?)\b/i, ["💸", "🪙", "🧾", "🏦", "🎟️", "🛒"]],
    [/\b(fast\w*|speed|benchmarks?|beats?|record|faster)\b/i, ["⚡", "🏎️", "⏱️", "🏁", "🥇", "🐆"]],
    [/\b(law|court|ban\w*|regulat\w*|policy|government|lawsuit)\b/i, ["⚖️", "🏛️", "📜", "🧑‍⚖️", "🗳️"]],
    [/\b(science|research\w*|paper|medical|health|drug|biology)\b/i, ["🔬", "🧪", "🧬", "🩺", "🔭", "📐"]],
    [/\b(games?|gaming|unity|3d)\b/i, ["🎮", "👾", "🎲", "🏰", "🧊"]],
];
const GENERAL_EMOJIS = [
    "🧩", "🪴", "🎯", "🫡", "😮‍💨", "🥷", "🧲", "🪐", "🌊", "🎁", "🍳", "🎈", "🧃", "🪩", "😳", "🫠", "🙌", "🤝",
    "😅", "🫣", "🥹", "🪜", "🌶️", "🎢", "🛸", "🌱", "🐣", "🦉", "🦊", "🐢", "🦄", "🍀", "🎪", "🏄", "🧨", "🛰️",
];

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const isEmoji = (segment) => /\p{Emoji_Presentation}|\p{Emoji}\uFE0F/u.test(segment);

export function findEmojis(text) {
    return [...graphemes.segment(text || "")].map(({ segment }) => segment).filter(isEmoji);
}

/** The format used least in this batch, then least in recent posts, then at random. */
function pickFormat(formats, story, batchUses, recentUses, random) {
    const options = Object.keys(formats)
        .filter((id) => !formats[id].fits || formats[id].fits(story))
        .map((id) => ({ id, batch: batchUses.get(id) || 0, recent: recentUses.get(id) || 0, tie: random() }))
        .sort((a, b) => a.batch - b.batch || a.recent - b.recent || a.tie - b.tie);
    const { id } = options[0];
    batchUses.set(id, (batchUses.get(id) || 0) + 1);
    return id;
}

/** An emoji on the story's subject that this batch and recent posts have not used. */
function pickEmoji(story, taken, recent, random) {
    const text = `${story.title} ${story.description}`;
    const themed = EMOJI_THEMES.filter(([pattern]) => pattern.test(text)).flatMap(([, emojis]) => emojis);
    const free = (emojis) => emojis.filter((emoji) => !taken.has(emoji));
    const fresh = (emojis) => free(emojis).filter((emoji) => !recent.includes(emoji));

    let options = [themed, GENERAL_EMOJIS].map(fresh).find((emojis) => emojis.length);
    if (!options) {
        // Everything was used lately, so take the one used longest ago.
        options = free([...themed, ...GENERAL_EMOJIS]).sort((a, b) => recent.indexOf(b) - recent.indexOf(a)).slice(0, 1);
    }
    const emoji = options[Math.floor(random() * options.length)];
    taken.add(emoji);
    return emoji;
}

function countStyles(posts, platform) {
    const uses = new Map();
    for (const id of posts.map((post) => post.style?.[platform]).filter(Boolean)) uses.set(id, (uses.get(id) || 0) + 1);
    return uses;
}

/** Adds `style` and `emoji`, each with one value for X and one for Threads. `recentPosts` is newest first. */
export function assignStyles(stories, recentPosts = [], random = Math.random) {
    const batchUses = { x: new Map(), threads: new Map() };
    const recentUses = { x: countStyles(recentPosts, "x"), threads: countStyles(recentPosts, "threads") };
    const recentEmojis = [...new Set(recentPosts.flatMap((post) => findEmojis(`${post.text} ${post.threadsText || ""}`)))];
    const taken = new Set();

    return stories.map((story) => ({
        ...story,
        style: {
            x: pickFormat(X_FORMATS, story, batchUses.x, recentUses.x, random),
            threads: pickFormat(THREADS_FORMATS, story, batchUses.threads, recentUses.threads, random),
        },
        emoji: {
            x: pickEmoji(story, taken, recentEmojis, random),
            threads: pickEmoji(story, taken, recentEmojis, random),
        },
    }));
}

/** Leaves exactly one emoji in the text, the assigned one, where the writer put its first. */
export function applyEmoji(text, emoji) {
    if (!text || !emoji) return text;
    let placed = false;
    const output = [...graphemes.segment(text)].map(({ segment }) => {
        if (!isEmoji(segment)) return segment;
        if (placed) return "";
        placed = true;
        return emoji;
    }).join("");
    const result = placed ? output : output.replace(/^.*$/m, (line) => `${line} ${emoji}`);
    return result.replace(/ {2,}/g, " ").replace(/ *\n */g, "\n").trim();
}

const TIRED_PHRASES = [
    /\bthis is (?:actually|genuinely|honestly|absolutely|just)? ?(?:wild|insane|crazy|unbelievable)\b/i,
    /^(?:man|okay|ok|wow|whoa)\b[.,!…]/i,
    /\bgame[- ]?chang(?:er|ing)\b/i,
    /\blet that sink in\b/i,
    /\bnobody is talking about\b/i,
    /\bchanges everything\b/i,
    /\bi(?:'|’)?m going to be honest\b/i,
];

function openerKey(text) {
    return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).slice(0, 3).join(" ");
}

export function firstLine(text) {
    return (text || "").split("\n")[0].trim();
}

/** Worn-out phrases, and openings shared with an earlier post. For the rework agent to fix; never a reason to drop a post. */
export function findStyleNotes(text, otherTexts) {
    const notes = TIRED_PHRASES.flatMap((pattern) => {
        const match = text.match(pattern);
        return match ? [`worn-out phrase "${match[0]}"`] : [];
    });
    const key = openerKey(text);
    if (key && otherTexts.some((other) => openerKey(other || "") === key)) notes.push(`opens like another post ("${key}")`);
    return notes;
}
