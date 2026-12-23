import { getDateDaysAgo, getTodayDate } from "./dates.js";
import { store } from "./storage.js";

/**
 * Two stores:
 * - "stats" holds counters: total, platform:<id>, day:<date> (posts shared), generated:<date>
 *   and tokens:<date>, plus lastReset. They are tiny, so they are kept.
 * - "generations" holds the details of each generation and is cleaned after 7 days.
 */
const STATS = "stats";
const GENERATIONS = "generations";
const GENERATION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const WEEK_DAYS = 7;

// ==================== Recording ====================

/** Count a post that was shared to a platform. */
export async function recordPost(platform) {
    try {
        await store.add(STATS, { total: 1, [`platform:${platform}`]: 1, [`day:${getTodayDate()}`]: 1 });
    } catch (error) {
        console.error("Failed to record post:", error);
    }
}

const sum = (items, pick) => items.reduce((total, item) => total + (pick(item) || 0), 0);
const callTokens = (call) => (call.inputTokens || 0) + (call.outputTokens || 0);

/**
 * Save how a generation went. `calls` are the model calls reported by askModel(), and `review`
 * is what the reviewer and rework agents did.
 * Never throws, so a stats problem can't lose a finished batch.
 */
export async function recordGeneration({ trigger, startedAt, postCount, error = null, calls, review = null }) {
    const generation = {
        id: `gen_${startedAt}_${Math.random().toString(36).slice(2, 8)}`,
        at: new Date(startedAt).toISOString(),
        durationMs: Date.now() - startedAt,
        trigger,
        postCount,
        error,
        inputTokens: sum(calls, (call) => call.inputTokens),
        outputTokens: sum(calls, (call) => call.outputTokens),
        calls,
        review,
    };

    try {
        const today = getTodayDate();
        await store.set(GENERATIONS, { [generation.id]: generation });
        await store.add(STATS, {
            [`generated:${today}`]: postCount,
            [`tokens:${today}`]: generation.inputTokens + generation.outputTokens,
        });
        await removeOldGenerations();
    } catch (cause) {
        console.error("Failed to record generation:", cause);
    }
}

function isRecent(generation) {
    return Date.now() - new Date(generation.at).getTime() <= GENERATION_RETENTION_MS;
}

async function removeOldGenerations() {
    const all = Object.values(await store.getAll(GENERATIONS));
    await store.remove(GENERATIONS, all.filter((item) => !isRecent(item)).map((item) => item.id));
}

// ==================== Reading ====================

/** Generations of the last 7 days, newest first. */
async function readGenerations() {
    const all = Object.values(await store.getAll(GENERATIONS));
    return all.filter(isRecent).sort((a, b) => b.at.localeCompare(a.at));
}

export async function getLastGeneration() {
    return (await readGenerations())[0] || null;
}

/** Calls, failures and tokens of each model, busiest first. */
export function summarizeModels(generations) {
    const models = new Map();
    for (const call of generations.flatMap((generation) => generation.calls)) {
        const key = `${call.provider}:${call.model}`;
        const entry = models.get(key) || { provider: call.provider, model: call.model, calls: 0, failed: 0, tokens: 0 };
        entry.calls += 1;
        if (!call.ok) entry.failed += 1;
        entry.tokens += callTokens(call);
        models.set(key, entry);
    }
    return [...models.values()].sort((a, b) => b.calls - a.calls || b.tokens - a.tokens);
}

/** Everything on the stats screen, with one entry for each of the last `days` days, oldest first. */
export async function getStats(days = 30) {
    const [counters, generations] = await Promise.all([store.getAll(STATS), readGenerations()]);
    const count = (field) => Number(counters[field]) || 0;
    const dayStats = (date) => ({
        date,
        generated: count(`generated:${date}`),
        posted: count(`day:${date}`),
        tokens: count(`tokens:${date}`),
    });
    const lastDays = (length) => Array.from({ length }, (_, i) => dayStats(getDateDaysAgo(length - 1 - i)));

    const week = lastDays(WEEK_DAYS);
    const succeeded = generations.filter((generation) => !generation.error);

    return {
        totalPosts: count("total"),
        platforms: { x: count("platform:x"), threads: count("platform:threads") },
        today: week.at(-1),
        week: {
            generated: sum(week, (day) => day.generated),
            posted: sum(week, (day) => day.posted),
            tokens: sum(week, (day) => day.tokens),
        },
        days: lastDays(days),
        generations: {
            total: generations.length,
            failed: generations.length - succeeded.length,
            averageMs: succeeded.length ? Math.round(sum(succeeded, (item) => item.durationMs) / succeeded.length) : null,
        },
        models: summarizeModels(generations),
        lastReset: counters.lastReset || null,
    };
}

export async function resetStats() {
    await store.replace(STATS, { lastReset: new Date().toISOString() });
    await store.remove(GENERATIONS, await store.fields(GENERATIONS));
}
