/**
 * LLM providers behind one call: generateText({ prompt }).
 *
 * LLM_PROVIDER picks the provider. A comma-separated list is tried in order,
 * e.g. LLM_PROVIDER=fastrouter,gemini falls back to Gemini when the free quota is used up.
 */

const DEFAULT_PROVIDER = "gemini";
const TEMPERATURE = 0.9;
const TOP_P = 0.95;
const MAX_OUTPUT_TOKENS = 8192;
const DEFAULT_TIMEOUT_MS = 55000;
const ERROR_BODY_LIMIT = 500;

// Every provider except Gemini speaks the OpenAI chat completions format.
const PROVIDERS = {
    gemini: {
        label: "Google Gemini",
        apiKeyEnv: "GEMINI_API_KEY",
        modelEnv: "GEMINI_MODEL",
        defaultModel: "gemini-2.5-flash",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        request: requestGemini,
    },
    fastrouter: {
        label: "FastRouter",
        apiKeyEnv: "FASTROUTER_API_KEY",
        modelEnv: "FASTROUTER_MODEL",
        defaultModel: "fastrouter/free", // Routes to any available free model
        baseUrlEnv: "FASTROUTER_BASE_URL",
        baseUrl: "https://api.fastrouter.ai/api/v1",
        request: requestChatCompletion,
    },
    custom: {
        label: "Custom (OpenAI-compatible)",
        apiKeyEnv: "CUSTOM_LLM_API_KEY",
        modelEnv: "CUSTOM_LLM_MODEL",
        baseUrlEnv: "CUSTOM_LLM_BASE_URL",
        request: requestChatCompletion,
    },
};

export class LLMError extends Error {
    constructor(message, { provider, status = null } = {}) {
        super(message);
        this.name = "LLMError";
        this.provider = provider;
        this.status = status;
    }
}

function readEnv(name) {
    return (name && process.env[name]?.trim()) || "";
}

function getProviderNames() {
    const names = (readEnv("LLM_PROVIDER") || DEFAULT_PROVIDER)
        .split(",")
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean);
    return [...new Set(names)];
}

function resolveProvider(name) {
    const provider = PROVIDERS[name];
    const apiKey = readEnv(provider.apiKeyEnv);
    const model = readEnv(provider.modelEnv) || provider.defaultModel || "";
    const baseUrl = (readEnv(provider.baseUrlEnv) || provider.baseUrl || "").replace(/\/+$/, "");

    const missing = [];
    if (!apiKey) missing.push(provider.apiKeyEnv);
    if (!model) missing.push(provider.modelEnv);
    if (!baseUrl) missing.push(provider.baseUrlEnv);

    return { name, label: provider.label, request: provider.request, apiKey, model, baseUrl, missing };
}

/** Selected providers that are ready to use, in order. Throws when there are none. */
function getActiveProviders() {
    const names = getProviderNames();
    const unknown = names.filter((name) => !Object.hasOwn(PROVIDERS, name));
    if (unknown.length || !names.length) {
        throw new Error(
            `Unknown LLM_PROVIDER: ${unknown.join(", ") || "(empty)"}. Use one of: ${Object.keys(PROVIDERS).join(", ")}`
        );
    }

    const selected = names.map(resolveProvider);
    const ready = selected.filter((provider) => !provider.missing.length);
    if (!ready.length) {
        const missing = selected.flatMap((provider) => provider.missing);
        throw new Error(`Missing required environment variable: ${missing.join(", ")}`);
    }
    return ready;
}

/** Throws a readable error when no selected provider can be used. */
export function assertLLMConfigured() {
    getActiveProviders();
}

/** Selected providers for the settings screen. Never includes keys. */
export function getLLMStatus() {
    return getProviderNames().map((name) => {
        if (!Object.hasOwn(PROVIDERS, name)) {
            return { name, label: name, model: null, configured: false, missing: ["LLM_PROVIDER"] };
        }
        const { label, model, missing } = resolveProvider(name);
        return { name, label, model: model || null, configured: missing.length === 0, missing };
    });
}

async function postJson(provider, url, { headers, body, signal }) {
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        signal,
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        const errorText = (await response.text()).slice(0, ERROR_BODY_LIMIT);
        throw new LLMError(`${provider.label} API error (${response.status}): ${errorText}`, {
            provider: provider.name,
            status: response.status,
        });
    }
    return response.json();
}

async function requestGemini(provider, { prompt, signal }) {
    const data = await postJson(provider, `${provider.baseUrl}/models/${provider.model}:generateContent`, {
        headers: { "x-goog-api-key": provider.apiKey },
        signal,
        body: {
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            safetySettings: [
                { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
                { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
                { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
                { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
            ],
            generationConfig: {
                temperature: TEMPERATURE,
                maxOutputTokens: MAX_OUTPUT_TOKENS,
                topP: TOP_P,
                topK: 40,
            },
        },
    });

    return data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text)
        .filter(Boolean)
        .join("");
}

async function requestChatCompletion(provider, { prompt, signal }) {
    const data = await postJson(provider, `${provider.baseUrl}/chat/completions`, {
        headers: { Authorization: `Bearer ${provider.apiKey}` },
        signal,
        body: {
            model: provider.model,
            messages: [{ role: "user", content: prompt }],
            temperature: TEMPERATURE,
            top_p: TOP_P,
            max_tokens: MAX_OUTPUT_TOKENS,
            stream: false,
        },
    });

    // Some open models put their reasoning inline, which would break JSON extraction.
    return data?.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/**
 * Send the prompt to the selected providers in order and return the first answer.
 * Each provider that is left gets an equal share of the time that is left.
 */
export async function generateText({ prompt, timeoutMs = DEFAULT_TIMEOUT_MS }) {
    const providers = getActiveProviders();
    const deadline = Date.now() + timeoutMs;
    const errors = [];

    for (const [index, provider] of providers.entries()) {
        const share = Math.max(0, deadline - Date.now()) / (providers.length - index);
        const signal = AbortSignal.timeout(Math.floor(share));
        try {
            const text = await provider.request(provider, { prompt, signal });
            if (!text) {
                throw new LLMError(`No content in ${provider.label} response`, { provider: provider.name });
            }
            return { text, provider: provider.name, model: provider.model };
        } catch (error) {
            const failure = error instanceof LLMError
                ? error
                : new LLMError(
                    signal.aborted
                        ? `${provider.label} timed out after ${Math.round(share / 1000)}s`
                        : `${provider.label} request failed: ${error.message}`,
                    { provider: provider.name }
                );
            console.warn(`[LLM] ${provider.name} (${provider.model}) failed: ${failure.message}`);
            errors.push(failure);
        }
    }

    if (errors.length === 1) throw errors[0];
    throw new LLMError(errors.map((error) => error.message).join(" | "), {
        provider: errors.map((error) => error.provider).join(","),
    });
}
