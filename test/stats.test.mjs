import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// The file store works in the current folder, so use a temporary one.
for (const name of ["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL", "VERCEL"]) delete process.env[name];
process.chdir(await fs.mkdtemp(path.join(os.tmpdir(), "stats-test-")));
const { getLastGeneration, getStats, recordGeneration, recordPost, resetStats } = await import("../src/lib/stats.js");
const { askModel } = await import("../src/lib/llm.js");

const DAY_MS = 24 * 60 * 60 * 1000;
const call = (extra) => ({
    agent: "writer", provider: "FastRouter", model: "a/gemma:free", ok: true, durationMs: 900, inputTokens: 100, outputTokens: 50, ...extra,
});

test("counts posts, tokens, models and failures, and forgets generation details after 7 days", async () => {
    const startedAt = Date.now();
    await recordGeneration({ trigger: "daily", startedAt: startedAt - 8 * DAY_MS, postCount: 0, calls: [] });
    assert.equal(await getLastGeneration(), null);

    await recordGeneration({ trigger: "manual", startedAt: startedAt - 4000, postCount: 9, calls: [call(), call({ ok: false, outputTokens: 0 })] });
    await recordGeneration({ trigger: "manual", startedAt, postCount: 0, error: "Quota", calls: [] });
    await recordPost("threads");

    const stats = await getStats(14);
    assert.equal(stats.days.length, 14);
    assert.deepEqual({ ...stats.today, date: null }, { date: null, generated: 9, posted: 1, tokens: 250 });
    assert.deepEqual(stats.days.at(-1), stats.today);
    assert.deepEqual(stats.week, { generated: 9, posted: 1, tokens: 250 });
    assert.deepEqual(stats.platforms, { x: 0, threads: 1 });
    assert.equal(stats.generations.total, 2);
    assert.equal(stats.generations.failed, 1);
    assert.ok(stats.generations.averageMs >= 4000);
    assert.deepEqual(stats.models, [{ provider: "FastRouter", model: "a/gemma:free", calls: 2, failed: 1, tokens: 250 }]);
    assert.equal((await getLastGeneration()).error, "Quota");

    await resetStats();
    assert.equal((await getStats(7)).week.generated, 0);
    assert.equal(await getLastGeneration(), null);
});

test("askModel reports the tokens of every attempt, for both API formats", async (t) => {
    process.env.LLM_PROVIDER = "fastrouter:one,gemini:gemini-3.8-flash";
    process.env.FASTROUTER_API_KEY = "test";
    process.env.GEMINI_API_KEY = "test";
    t.mock.method(globalThis, "fetch", async (url) => Response.json(
        String(url).includes("generateContent")
            ? {
                candidates: [{ content: { parts: [{ text: "good" }] } }],
                usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 2, thoughtsTokenCount: 3 },
            }
            : { choices: [{ message: { content: "bad" } }], usage: { prompt_tokens: 10, completion_tokens: 4 } }
    ));

    const calls = [];
    const parse = (text) => {
        if (text === "bad") throw new Error("unusable");
        return text;
    };
    assert.equal(await askModel({ prompt: "hi", agent: "curator", parse, timeoutMs: 9000, onCall: (item) => calls.push(item) }), "good");
    assert.deepEqual(
        calls.map(({ provider, ok, inputTokens, outputTokens }) => [provider, ok, inputTokens, outputTokens]),
        [["FastRouter", false, 10, 4], ["Google Gemini", true, 7, 5]]
    );
});
