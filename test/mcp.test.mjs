import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import http from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

process.env.AUTH_PASSWORD = "secret";
const { createCallbackUrl, exchangeToken, findAuthorizeProblem, isAllowedRedirect, isValidAccessToken } =
    await import("../src/lib/oauth.js");
const { createSessionToken } = await import("../src/lib/session.js");

const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const verifier = "a".repeat(43);
const request = {
    response_type: "code",
    client_id: "client",
    redirect_uri: CALLBACK,
    state: "xyz",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
};
const getCode = async () => new URL(await createCallbackUrl(request)).searchParams.get("code");
const swap = (code, changes = {}) => exchangeToken({
    grant_type: "authorization_code", code, client_id: "client", redirect_uri: CALLBACK, code_verifier: verifier, ...changes,
});

test("codes are only sent to Claude or to this computer", () => {
    assert.ok(isAllowedRedirect(CALLBACK));
    assert.ok(isAllowedRedirect("http://localhost:3118/callback"));
    assert.ok(isAllowedRedirect("http://127.0.0.1:9/callback"));
    for (const uri of [
        "https://evil.test/", "http://localhost.evil.test/", "http://localhost@evil.test/", `${CALLBACK}.evil`,
        "https://claude.ai/other", "javascript:alert(1)", undefined,
    ]) {
        assert.equal(isAllowedRedirect(uri), false, String(uri));
    }
    assert.equal(findAuthorizeProblem(request), null);
    assert.ok(findAuthorizeProblem({ ...request, code_challenge_method: "plain" }));
});

test("a code gives tokens, and the refresh token gives new ones", async () => {
    const tokens = await swap(await getCode());
    assert.ok(await isValidAccessToken(tokens.access_token));
    const refreshed = await exchangeToken({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: "client" });
    assert.ok(await isValidAccessToken(refreshed.access_token));
});

test("wrong verifier, client, address or expired codes are refused", async () => {
    const code = await getCode();
    for (const changes of [
        { code_verifier: "b".repeat(43) }, { code_verifier: undefined }, { client_id: "other" },
        { redirect_uri: "http://localhost/callback" }, { code: `${code}0` },
    ]) {
        assert.deepEqual(await swap(code, changes), { error: "invalid_grant" });
    }
    const now = Date.now;
    Date.now = () => now() + 61_000;
    try {
        assert.deepEqual(await swap(code), { error: "invalid_grant" });
    } finally {
        Date.now = now;
    }
});

test("only access tokens open the MCP server", async () => {
    const code = await getCode();
    const tokens = await swap(code);
    for (const token of [undefined, "", "x.y", code, tokens.refresh_token, await createSessionToken()]) {
        assert.equal(await isValidAccessToken(token), false);
    }
});

test("the local server reads posts from Redis without writing", async (t) => {
    const generatedAt = new Date().toISOString();
    const batch = (tweets) => ({ date: "2026-01-01", generatedAt, tweets });
    const saved = {
        runs: { run_1: { id: "run_1", ...batch([{ text: "GPT news" }, { text: "Repo news", threadsText: "Long repo news" }]) } },
        days: { "2026-01-01": batch([{ text: "Repo news", posted: true, postedTo: ["x"] }]) },
        stats: { total: 1, "platform:x": 1 },
        generations: {},
    };
    const commands = [];
    const answer = (command) => {
        commands.push(command[0].toLowerCase());
        const values = saved[command[1].split(":")[1]];
        return { result: Object.entries(values).flatMap(([field, value]) => [field, JSON.stringify(value)]) };
    };
    const redis = http.createServer(async (req, res) => {
        const body = JSON.parse(Buffer.concat(await req.toArray()).toString());
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(Array.isArray(body[0]) ? body.map(answer) : answer(body)));
    });
    await new Promise((resolve) => redis.listen(0, "127.0.0.1", resolve));
    t.after(() => redis.close());

    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL("../mcp-server/index.mjs", import.meta.url))],
        cwd: "/",
        env: { KV_REST_API_URL: `http://127.0.0.1:${redis.address().port}`, KV_REST_API_TOKEN: "test" },
    }));
    t.after(() => client.close());
    const call = async (name, args = {}) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text);

    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name), ["list_posts", "get_stats", "get_last_generation", "get_trending_news"]);

    const all = await call("list_posts");
    assert.equal(all.total, 2);
    const [post] = (await call("list_posts", { query: "long REPO", posted: true })).posts;
    assert.equal(post.xText, "Repo news");
    assert.equal(post.threadsText, "Long repo news");
    assert.deepEqual(post.postedTo, ["x"]);
    assert.equal((await call("list_posts", { date: "2025-01-01" })).total, 0);
    assert.equal((await call("get_stats")).totalPosts, 1);
    assert.equal(await call("get_last_generation"), null);
    assert.deepEqual([...new Set(commands)], ["hgetall"]);
});
