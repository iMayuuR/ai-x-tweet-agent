/**
 * Signed session tokens for the login cookie.
 *
 * A token is `<expiry>.<random id>.<signature>`, signed with a key derived from
 * AUTH_PASSWORD. It needs no storage (Vercel has no shared disk), it can't be
 * made without the password, and changing the password signs everyone out.
 *
 * Uses Web Crypto so it runs in both middleware and route handlers.
 */

export const SESSION_COOKIE = "auth_token";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days, in seconds

const encoder = new TextEncoder();

function toHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(secret, message) {
    const key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    );
    return toHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message))));
}

/** Compare two strings without leaking, through timing, where they differ. */
export async function safeEqual(a, b) {
    if (typeof a !== "string" || typeof b !== "string") return false;

    // Hash both with a one-time key so the loop always runs over equal lengths.
    const key = crypto.randomUUID();
    const [x, y] = await Promise.all([hmac(key, a), hmac(key, b)]);
    let diff = 0;
    for (let i = 0; i < x.length; i++) {
        diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
    }
    return diff === 0;
}

/** Local development may run without a password. Production may not. */
export function isAuthDisabled() {
    return !process.env.AUTH_PASSWORD && process.env.NODE_ENV !== "production";
}

/** Sign with the password. `purpose` keeps one kind of token from passing as another. */
export function signFor(purpose, payload) {
    return hmac(process.env.AUTH_PASSWORD, `${purpose}:${payload}`);
}

function sign(payload) {
    return signFor("session", payload);
}

export async function createSessionToken() {
    const expiresAt = Date.now() + SESSION_MAX_AGE * 1000;
    const id = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const payload = `${expiresAt}.${id}`;
    return `${payload}.${await sign(payload)}`;
}

export async function verifySessionToken(token) {
    if (!process.env.AUTH_PASSWORD || typeof token !== "string") return false;

    const match = token.match(/^((\d{13})\.[0-9a-f]{64})\.([0-9a-f]{64})$/);
    if (!match) return false;

    const [, payload, expiresAt, signature] = match;
    if (Number(expiresAt) <= Date.now()) return false;
    return safeEqual(signature, await sign(payload));
}
