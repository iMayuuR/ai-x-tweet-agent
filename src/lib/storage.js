import fs from "fs/promises";
import path from "path";
import { Redis } from "@upstash/redis";

/**
 * Small hash store used by cache.js.
 *
 * - Redis (Upstash) when its credentials are set. Data survives redeploys.
 * - JSON files otherwise: .cache/ locally, /tmp on Vercel. /tmp is wiped on
 *   every redeploy, so a Vercel deployment needs Redis to keep its data.
 *
 * set() takes an optional expiry time (ms since epoch). Redis then deletes those
 * fields by itself. The file store ignores it and relies on cleanup in cache.js.
 */
const KEY_PREFIX = "ai-x-tweet-agent:";

function createRedisStore(url, token) {
    const redis = new Redis({ url, token });
    const key = (name) => `${KEY_PREFIX}${name}`;

    return {
        get: (name, field) => redis.hget(key(name), field),
        getAll: async (name) => (await redis.hgetall(key(name))) || {},
        fields: (name) => redis.hkeys(key(name)),
        set: async (name, values, expiresAt = null) => {
            const tx = redis.multi().hset(key(name), values);
            // Writing a field clears its expiry, so it is set again every time.
            if (expiresAt) tx.hexpireat(key(name), Object.keys(values), Math.ceil(expiresAt / 1000));
            await tx.exec();
        },
        remove: async (name, fields) => {
            if (fields.length > 0) await redis.hdel(key(name), ...fields);
        },
        add: async (name, amounts) => {
            const tx = redis.multi();
            for (const [field, amount] of Object.entries(amounts)) tx.hincrby(key(name), field, amount);
            await tx.exec();
        },
        replace: async (name, values) => {
            await redis.multi().del(key(name)).hset(key(name), values).exec();
        },
    };
}

function createFileStore(dir) {
    const fileFor = (name) => path.join(dir, `store-${name}.json`);

    async function read(name) {
        try {
            return JSON.parse(await fs.readFile(fileFor(name), "utf-8"));
        } catch (error) {
            if (error.code === "ENOENT") return {};
            throw error;
        }
    }

    // Run updates one at a time so that parallel requests don't overwrite each other.
    let queue = Promise.resolve();
    function update(name, change) {
        const run = queue.then(async () => {
            const next = change(await read(name));
            await fs.mkdir(dir, { recursive: true });
            const tempFile = `${fileFor(name)}.tmp`;
            await fs.writeFile(tempFile, JSON.stringify(next, null, 2));
            await fs.rename(tempFile, fileFor(name));
        });
        queue = run.catch(() => {});
        return run;
    }

    return {
        get: async (name, field) => (await read(name))[field] ?? null,
        getAll: read,
        fields: async (name) => Object.keys(await read(name)),
        set: (name, values) => update(name, (data) => ({ ...data, ...values })),
        remove: async (name, fields) => {
            if (fields.length === 0) return;
            await update(name, (data) =>
                Object.fromEntries(Object.entries(data).filter(([field]) => !fields.includes(field)))
            );
        },
        add: (name, amounts) =>
            update(name, (data) => {
                const next = { ...data };
                for (const [field, amount] of Object.entries(amounts)) next[field] = (Number(next[field]) || 0) + amount;
                return next;
            }),
        replace: (name, values) => update(name, () => values),
    };
}

function createStore() {
    // Vercel's Upstash integration sets the KV_* names; Upstash's console gives the others.
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    if (url && token) return createRedisStore(url, token);

    if (process.env.VERCEL) {
        console.warn("[storage] No Redis credentials set. Tweets and stats will be lost on redeploy.");
        return createFileStore(path.join("/tmp", ".ai-tweet-cache"));
    }
    return createFileStore(path.join(process.cwd(), ".cache"));
}

// Shared across route bundles, so the file store's update queue is too.
const globalStore = globalThis;
export const store = (globalStore.__tweetStore ??= createStore());
