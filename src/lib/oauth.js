/**
 * A small OAuth 2.1 server for /api/mcp, because Claude's custom connectors sign in with OAuth.
 * The app has one user, so signing in means entering AUTH_PASSWORD.
 *
 * Nothing is stored: codes and tokens are signed with AUTH_PASSWORD, like the login cookie.
 * Changing the password disconnects every client.
 */
import { safeEqual, signFor } from "./session.js";

const PURPOSE = "mcp";
const CODE_SECONDS = 60;
const ACCESS_SECONDS = 60 * 60;
const REFRESH_SECONDS = 90 * 24 * 60 * 60; // Starts again with every refresh

export const MCP_PATH = "/api/mcp";
export const METADATA_PATH = "/.well-known/oauth-protected-resource";

const CLAUDE_CALLBACKS = [
    "https://claude.ai/api/mcp/auth_callback",
    "https://claude.com/api/mcp/auth_callback",
];

/**
 * Codes are only sent to Claude, or to an app on the user's own computer (Claude Code). Anyone
 * can register a client, so without this a crafted link could send a code to another site.
 */
export function isAllowedRedirect(uri) {
    if (CLAUDE_CALLBACKS.includes(uri)) return true;
    if (!URL.canParse(uri)) return false;
    const { protocol, hostname, username, password } = new URL(uri);
    return protocol === "http:" && ["localhost", "127.0.0.1"].includes(hostname) && !username && !password;
}

async function createToken(type, seconds, data) {
    const body = JSON.stringify({ ...data, type, expiresAt: Date.now() + seconds * 1000 });
    const payload = Buffer.from(body).toString("base64url");
    return `${payload}.${await signFor(PURPOSE, payload)}`;
}

/** The token's data, or null if it is expired, of another type or not signed by us. */
async function readToken(type, token) {
    if (!process.env.AUTH_PASSWORD || typeof token !== "string") return null;
    const [payload, signature, ...rest] = token.split(".");
    if (!signature || rest.length) return null;
    if (!(await safeEqual(signature, await signFor(PURPOSE, payload)))) return null;

    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    return data.type === type && data.expiresAt > Date.now() ? data : null;
}

export async function isValidAccessToken(token) {
    return Boolean(await readToken("access", token));
}

/** What is wrong with an authorization request, or null if it can go ahead. */
export function findAuthorizeProblem(params) {
    if (!isAllowedRedirect(params.redirect_uri)) return "This app only connects to Claude.";
    if (!params.client_id) return "The request has no client_id.";
    if (params.response_type !== "code") return "Only response_type=code is supported.";
    if (!params.code_challenge || params.code_challenge_method !== "S256") return "PKCE with S256 is required.";
    return null;
}

/** Where to send the browser after the right password was entered. */
export async function createCallbackUrl(params) {
    const code = await createToken("code", CODE_SECONDS, {
        clientId: params.client_id,
        redirectUri: params.redirect_uri,
        challenge: params.code_challenge,
    });
    const url = new URL(params.redirect_uri);
    url.searchParams.set("code", code);
    if (params.state) url.searchParams.set("state", params.state);
    return url.toString();
}

async function issueTokens(clientId) {
    return {
        access_token: await createToken("access", ACCESS_SECONDS, { clientId }),
        token_type: "Bearer",
        expires_in: ACCESS_SECONDS,
        refresh_token: await createToken("refresh", REFRESH_SECONDS, { clientId }),
    };
}

async function toChallenge(verifier) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    return Buffer.from(digest).toString("base64url");
}

/** Swap a code or a refresh token for new tokens. Returns { error } when it is refused. */
export async function exchangeToken(params) {
    if (params.grant_type === "authorization_code") {
        const code = await readToken("code", params.code);
        const isValid = code
            && code.clientId === params.client_id
            && code.redirectUri === params.redirect_uri
            && params.code_verifier
            && code.challenge === (await toChallenge(params.code_verifier));
        return isValid ? issueTokens(code.clientId) : { error: "invalid_grant" };
    }
    if (params.grant_type === "refresh_token") {
        const refresh = await readToken("refresh", params.refresh_token);
        const isValid = refresh && (!params.client_id || refresh.clientId === params.client_id);
        return isValid ? issueTokens(refresh.clientId) : { error: "invalid_grant" };
    }
    return { error: "unsupported_grant_type" };
}
