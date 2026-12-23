/**
 * LLM providers behind one call: generateText({ prompt, agent, timeoutMs }).
 *
 * LLM_PROVIDER picks the provider, optionally with a model: "fastrouter" or
 * "fastrouter:openai/gpt-oss-120b:free". A comma-separated list is tried in order.
 * LLM_CURATOR, LLM_WRITER and LLM_EDITOR take the same format and override it for one agent.
 */

const AGENT_ENVS = {
    curator: "LLM_CURATOR",
    writer: "LLM_WRITER",
    editor: "LLM_EDITOR",
};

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
        defaultModel: "gemini-3.8-flash",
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

/** Ordered "provider[:model]" choices for an agent. Model ids can contain colons. */
function getChoices(agent) {
    const setting = readEnv(AGENT_ENVS[agent]) || readEnv("LLM_PROVIDER") || DEFAULT_PROVIDER;
    const entries = setting.split(",").map((entry) => entry.trim()).filter(Boolean);
    return [...new Set(entries)].map((entry) => {
        const [name, ...model] = entry.split(":");
        return { name: name.trim().toLowerCase(), model: model.join(":").trim() };
    });
}

function resolveProvider({ name, model: chosenModel }) {
    const provider = PROVIDERS[name];
    const apiKey = readEnv(provider.apiKeyEnv);
    const model = chosenModel || readEnv(provider.modelEnv) || provider.defaultModel || "";
    const baseUrl = (readEnv(provider.baseUrlEnv) || provider.baseUrl || "").replace(/\/+$/, "");

    const missing = [];
    if (!apiKey) missing.push(provider.apiKeyEnv);
    if (!model) missing.push(provider.modelEnv);
    if (!baseUrl) missing.push(provider.baseUrlEnv);

    return { name, label: provider.label, request: provider.request, apiKey, model, baseUrl, missing };
}

/** Providers for an agent that are ready to use, in order. Throws when there are none. */
function getActiveProviders(agent) {
    const choices = getChoices(agent);
    const unknown = choices.map(({ name }) => name).filter((name) => !Object.hasOwn(PROVIDERS, name));
    if (unknown.length || !choices.length) {
        throw new Error(
            `Unknown AI provider: ${unknown.join(", ") || "(empty)"}. Use one of: ${Object.keys(PROVIDERS).join(", ")}`
        );
    }

    const selected = choices.map(resolveProvider);
    const ready = selected.filter((provider) => !provider.missing.length);
    if (!ready.length) {
        const missing = selected.flatMap((provider) => provider.missing);
        throw new Error(`Missing required environment variable: ${[...new Set(missing)].join(", ")}`);
    }
    return ready;
}

/** Throws a readable error when an agent has no provider it can use. */
export function assertLLMConfigured() {
    Object.keys(AGENT_ENVS).forEach(getActiveProviders);
}

/** The providers of each agent for the settings screen. Never includes keys. */
export function getLLMStatus() {
    return Object.keys(AGENT_ENVS).map((agent) => ({
        agent,
        providers: getChoices(agent).map((choice) => {
            if (!Object.hasOwn(PROVIDERS, choice.name)) {
                return { label: choice.name, model: null, problem: "Unknown provider" };
            }
            const { label, model, missing } = resolveProvider(choice);
            return { label, model: model || null, problem: missing.length ? `Set ${missing.join(", ")}` : null };
        }),
    }));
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
    // Gemini 3 and later think by default. Low keeps three agents inside the time limit.
    const isGemini2 = provider.model.startsWith("gemini-2");
    const tuning = isGemini2
        ? { temperature: TEMPERATURE, topP: TOP_P, topK: 40 }
        : { thinkingConfig: { thinkingLevel: "low" } };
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
            generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, ...tuning },
        },
    });

    return data?.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought)
        .map((part) => part.text)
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
 * Send the prompt to the agent's providers in order and return the first answer.
 * Each provider that is left gets an equal share of the time that is left.
 */
export async function generateText({ prompt, agent, timeoutMs = DEFAULT_TIMEOUT_MS }) {
    const providers = getActiveProviders(agent);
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
