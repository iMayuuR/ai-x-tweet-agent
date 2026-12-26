import { NextResponse } from "next/server";
import { createCallbackUrl, findAuthorizeProblem } from "@/lib/oauth";
import { safeEqual } from "@/lib/session";

export const dynamic = "force-dynamic";

const PARAMS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method"];

const escapeHtml = (value) =>
    value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function page(content, status = 200) {
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect to AI Tweet Agent</title>
<style>
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #000; color: #f5f5f5; font: 16px/1.5 system-ui, sans-serif; }
main { width: min(360px, calc(100vw - 48px)); }
h1 { font-size: 22px; margin: 0 0 8px; }
p { color: #a3a3a3; margin: 0 0 20px; }
label { display: block; margin-bottom: 6px; }
input, button { box-sizing: border-box; width: 100%; padding: 12px; border-radius: 10px; font: inherit; }
input { background: #0a0a0a; color: inherit; border: 1px solid #404040; margin-bottom: 12px; }
button { background: #f5f5f5; color: #000; border: 0; font-weight: 600; cursor: pointer; }
.error { color: #f87171; margin-bottom: 12px; }
</style>
</head>
<body><main><h1>Connect to AI Tweet Agent</h1>${content}</main></body>
</html>`;
    return new NextResponse(html, {
        status,
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
            "Referrer-Policy": "no-referrer",
        },
    });
}

function signInPage(params, error = "") {
    const fields = PARAMS
        .filter((name) => params[name])
        .map((name) => `<input type="hidden" name="${name}" value="${escapeHtml(params[name])}">`)
        .join("");
    const { hostname } = new URL(params.redirect_uri);
    const app = hostname.startsWith("claude.") ? "Claude" : "An app on this computer";
    return page(`
<p>${app} (${escapeHtml(hostname)}) wants to read your posts, stats and trending news, and to generate new posts. It cannot publish or delete anything.</p>
<form method="post" action="/api/oauth/authorize">
${fields}
<label for="password">App password</label>
<input id="password" type="password" name="password" autocomplete="current-password" required autofocus>
${error && `<div class="error" role="alert">${error}</div>`}
<button type="submit">Allow</button>
</form>`, error ? 401 : 200);
}

/** GET /api/oauth/authorize - asks for the app's password. */
export async function GET(request) {
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const problem = findAuthorizeProblem(params);
    return problem ? page(`<p>${problem}</p>`, 400) : signInPage(params);
}

/** POST /api/oauth/authorize - checks the password and returns to Claude with a code. */
export async function POST(request) {
    const { password, ...params } = Object.fromEntries(new URLSearchParams(await request.text()));
    const problem = findAuthorizeProblem(params);
    if (problem) return page(`<p>${problem}</p>`, 400);

    if (!process.env.AUTH_PASSWORD) return page("<p>AUTH_PASSWORD is not set on the server.</p>", 503);
    if (!(await safeEqual(password, process.env.AUTH_PASSWORD))) return signInPage(params, "Wrong password");

    return NextResponse.redirect(await createCallbackUrl(params), 303);
}
