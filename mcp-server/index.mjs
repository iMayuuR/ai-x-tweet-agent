#!/usr/bin/env node
/** The MCP server for Claude on this computer, over stdio. See README.md in this folder. */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

// stdout carries the protocol, so the app's own logs go to stderr.
console.log = console.info = console.error;

const { KV_REST_API_URL, KV_REST_API_TOKEN, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN } = process.env;
if (!(KV_REST_API_URL || UPSTASH_REDIS_REST_URL) || !(KV_REST_API_TOKEN || UPSTASH_REDIS_REST_TOKEN)) {
    console.error("Set KV_REST_API_URL and KV_REST_API_TOKEN. Copy them from the project's settings on Vercel.");
    process.exit(1);
}

const { createMcpServer } = await import("../src/lib/mcp.js");
const { assertLLMConfigured } = await import("../src/lib/llm.js");

// Without AI keys this server only reads, which also works with the read-only Redis token.
let canGenerate = true;
try {
    assertLLMConfigured();
} catch {
    canGenerate = false;
}

await createMcpServer({ canGenerate }).connect(new StdioServerTransport());
