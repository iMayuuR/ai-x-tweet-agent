/**
 * LLM providers behind one call: askModel({ prompt, agent, parse, timeoutMs, onCall }).
 *
 * LLM_PROVIDER picks the provider, optionally with a model: "fastrouter" or
 * "fastrouter:openai/gpt-oss-120b:free". A comma-separated list is tried in order.
 * Each agent asks its preferred provider first, then those of LLM_PROVIDER, then any other with a key.
 * LLM_CURATOR, LLM_WRITER, LLM_REVIEWER and LLM_REWORK take the same format and replace all of that
 * for one agent.
 */

// Gemini's free tier allows few requests a day, so it gets the two agents that write the final text.
// The reviewer runs on another provider than the writer, so that no model checks its own work.
const AGENTS = {
    curator: { env: "LLM_CURATOR", prefers: "fastrouter" },
    writer: { env: "LLM_WRITER", prefers: "gemini" },
    reviewer: { env: "LLM_REVIEWER", prefers: "fastrouter", temperature: 0.2 }, // Judging needs no creativity
    rework: { env: "LLM_REWORK", prefers: "gemini" },
};

// Free models have a small daily quota each, so every agent starts with a different one and
// moves on when it is used up, slow or gives a broken answer. The last two think for 15 to 40
// seconds, so they are only backups. In tests, Gemma wrote the best hooks and kept to the facts.
const FASTROUTER_SLOW_MODELS = ["nvidia/nemotron-3-super:free", "sarvam/sarvam-105b:free"];
const FASTROUTER_FREE_MODELS = {
    curator: [
        "openai/gpt-oss-20b:free",
        "openai/gpt-oss-120b:free",
        "google/gemma4-26b:free",
        ...FASTROUTER_SLOW_MODELS,
    ],
    writer: [
        "google/gemma4-26b:free",
        "openai/gpt-oss-120b:free",
        "openai/gpt-oss-20b:free",
        ...FASTROUTER_SLOW_MODELS,
    ],
    reviewer: [
        "openai/gpt-oss-120b:free",
        "openai/gpt-oss-20b:free",
        "google/gemma4-26b:free",
        ...FASTROUTER_SLOW_MODELS,
    ],
    rework: [
        "google/gemma4-26b:free",
        "openai/gpt-oss-120b:free",
        "openai/gpt-oss-20b:free",
        ...FASTROUTER_SLOW_MODELS,
    ],
};

const TEMPERATURE = 0.9;
const TOP_P = 0.95;
const MAX_OUTPUT_TOKENS = 8192;
const GEMINI_MAX_OUTPUT_TOKENS = 16384; // Includes thinking tokens
const MIN_ATTEMPT_MS = 3000;
const FIRST_ATTEMPT_SHARE = 0.6; // Of the time left, so a slow model still leaves room for a backup
const ERROR_BODY_LIMIT = 500;

// Every provider except Gemini speaks the OpenAI chat completions format.
const PROVIDERS = {
    gemini: {
        label: "Google Gemini",
        apiKeyEnv: "GEMINI_API_KEY",
        modelEnv: "GEMINI_MODEL",
        defaultModels: () => ["gemini-3.8-flash"],
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        request: requestGemini,
    },
    fastrouter: {
        label: "FastRouter",
        apiKeyEnv: "FASTROUTER_API_KEY",
        modelEnv: "FASTROUTER_MODEL",
        defaultModels: (agent) => FASTROUTER_FREE_MODELS[agent],
        baseUrlEnv: "FASTROUTER_BASE_URL",
        baseUrl: "https://api.fastrouter.ai/api/v1",
        extraBody: { reasoning_effort: "low" }, // Longer thinking doesn't fit the time limit
        request: requestChatCompletion,
    },
    custom: {
        label: "Custom (OpenAI-compatible)",
        apiKeyEnv: "CUSTOM_LLM_API_KEY",
        modelEnv: "CUSTOM_LLM_MODEL",
        defaultModels: () => [],
        baseUrlEnv: "CUSTOM_LLM_BASE_URL",
        request: requestChatCompletion,
    },
};

/**
 * A failure with a message that is safe to show in the UI.
 * `status` is the HTTP status our own API should answer with, not the provider's.
 * `isAccountProblem` means the provider's other models would fail the same way.
 */
export class LLMError extends Error {
    constructor(message, { status = 502, isAccountProblem = false, cause } = {}) {
        super(message, { cause });
        this.name = "LLMError";
        this.status = status;
        this.isAccountProblem = isAccountProblem;
    }
}

function toHttpError({ label, apiKeyEnv, model }, status, body) {
    const cause = new Error(`${label} API error (${status}): ${body}`);
    if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid/i.test(body)) {
        return new LLMError(`${label} rejected the API key. Check ${apiKeyEnv}.`, { isAccountProblem: true, cause });
    }
    if (status === 402) {
        return new LLMError(`${label} needs more credit. Its free models can need a paid balance too.`, {
            isAccountProblem: true,
            cause,
        });
    }
    if (status === 404 || status === 410) {
        return new LLMError(`${label} doesn't offer the model "${model}" any more, or not for this key.`, { cause });
    }
    if (status === 429) {
        return new LLMError(`The ${label} quota or rate limit has been reached. Try again later.`, { status: 503, cause });
    }
    if (status >= 500) {
        return new LLMError(`${label} is down or overloaded right now. Try again in a few minutes.`, { status: 503, cause });
    }
    return new LLMError(`${label} rejected the request (error ${status}).`, { cause });
}

function readEnv(name) {
    return (name && process.env[name]?.trim()) || "";
}

function splitList(value) {
    return [...new Set(value.split(",").map((entry) => entry.trim()).filter(Boolean))];
}

const getProviderName = (entry) => entry.split(":")[0].trim().toLowerCase();

/** The preferred provider first, then LLM_PROVIDER in its own order, then the other providers with a key. */
function getDefaultEntries(prefers) {
    const chosen = splitList(readEnv("LLM_PROVIDER"));
    const names = chosen.map(getProviderName);
    const others = ["fastrouter", "gemini"].filter((name) => !names.includes(name) && readEnv(PROVIDERS[name].apiKeyEnv));
    const entries = [...chosen, ...others];
    const isPreferred = (entry) => getProviderName(entry) === prefers;
    const ordered = [...entries.filter(isPreferred), ...entries.filter((entry) => !isPreferred(entry))];
    return ordered.length ? ordered : ["gemini"];
}

/** Ordered provider and model choices for an agent. Model ids can contain colons. */
function getChoices(agent) {
    const { env, prefers } = AGENTS[agent];
    const setting = readEnv(env);
    return (setting ? splitList(setting) : getDefaultEntries(prefers)).flatMap((entry) => {
        const name = getProviderName(entry);
        const model = entry.split(":").slice(1).join(":").trim();
        if (model || !Object.hasOwn(PROVIDERS, name)) return [{ name, model }];

        const { modelEnv, defaultModels } = PROVIDERS[name];
        const chosen = splitList(readEnv(modelEnv));
        const models = chosen.length ? chosen : defaultModels(agent);
        return models.length ? models.map((id) => ({ name, model: id })) : [{ name, model: "" }];
    });
}

function resolveProvider({ name, model }) {
    const provider = PROVIDERS[name];
    const apiKey = readEnv(provider.apiKeyEnv);
    const baseUrl = (readEnv(provider.baseUrlEnv) || provider.baseUrl || "").replace(/\/+$/, "");

    const missing = [];
    if (!apiKey) missing.push(provider.apiKeyEnv);
    if (!model) missing.push(provider.modelEnv);
    if (!baseUrl) missing.push(provider.baseUrlEnv);

    return { name, apiKeyEnv: provider.apiKeyEnv, label: provider.label, request: provider.request, extraBody: provider.extraBody, apiKey, model, baseUrl, missing };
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
    Object.keys(AGENTS).forEach((agent) => getActiveProviders(agent));
}

/** The models of each agent, in order, for the settings screen. Never includes keys. */
export function getLLMStatus() {
    return Object.keys(AGENTS).map((agent) => ({
        agent,
        models: getChoices(agent).map((choice) => {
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
        throw toHttpError(provider, response.status, errorText);
    }
    return response.json();
}

async function requestGemini(provider, { prompt, signal, temperature }) {
    // Gemini 3 and later think by default. Low keeps all agents inside the time limit.
    const isGemini2 = provider.model.startsWith("gemini-2");
    const tuning = isGemini2
        ? { temperature, topP: TOP_P, topK: 40 }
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
            generationConfig: { maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS, ...tuning },
        },
    });

    const { promptTokenCount, candidatesTokenCount, thoughtsTokenCount } = data?.usageMetadata || {};
    return {
        text: data?.candidates?.[0]?.content?.parts
            ?.filter((part) => !part.thought)
            .map((part) => part.text)
            .filter(Boolean)
            .join(""),
        inputTokens: promptTokenCount || 0,
        outputTokens: (candidatesTokenCount || 0) + (thoughtsTokenCount || 0),
    };
}

async function requestChatCompletion(provider, { prompt, signal, temperature }) {
    const data = await postJson(provider, `${provider.baseUrl}/chat/completions`, {
        headers: { Authorization: `Bearer ${provider.apiKey}` },
        signal,
        body: {
            model: provider.model,
            messages: [{ role: "user", content: prompt }],
            temperature,
            top_p: TOP_P,
            max_tokens: MAX_OUTPUT_TOKENS,
            stream: false,
            ...provider.extraBody,
        },
    });

    return {
        // Some open models put their reasoning inline, which would break JSON extraction.
        text: data?.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/gi, "").trim(),
        inputTokens: data?.usage?.prompt_tokens || 0,
        outputTokens: data?.usage?.completion_tokens || 0,
    };
}

function toLLMError(error, { label, model }, timedOut) {
    if (error instanceof LLMError) return error;
    if (timedOut) {
        return new LLMError(`${label} (${model}) took too long to respond. Try again in a few minutes.`, {
            status: 504,
            cause: error,
        });
    }
    return new LLMError(`Couldn't reach ${label}. Try again in a few minutes.`, { status: 503, cause: error });
}

/**
 * Ask the agent's models in order and return the first answer that `parse` accepts.
 * `parse` turns the text into a result and throws when the answer is unusable.
 * `onCall` hears about every attempt, with its time and the tokens the provider reported.
 */
export async function askModel({ prompt, agent, parse, timeoutMs, onCall = () => {} }) {
    const deadline = Date.now() + timeoutMs;
    const failures = [];
    const skippedProviders = new Set();
    const providers = getActiveProviders(agent);
    const { temperature = TEMPERATURE } = AGENTS[agent];

    for (const [index, provider] of providers.entries()) {
        if (skippedProviders.has(provider.name)) continue;
        const timeLeft = deadline - Date.now();
        if (timeLeft < MIN_ATTEMPT_MS) break;

        const isLast = index === providers.length - 1;
        const attemptMs = isLast ? timeLeft : Math.max(MIN_ATTEMPT_MS, timeLeft * FIRST_ATTEMPT_SHARE);
        const signal = AbortSignal.timeout(Math.floor(attemptMs));
        const startedAt = Date.now();
        const tokens = { inputTokens: 0, outputTokens: 0 };
        const report = (ok) =>
            onCall({ agent, provider: provider.label, model: provider.model, ok, durationMs: Date.now() - startedAt, ...tokens });
        try {
            const { text, ...used } = await provider.request(provider, { prompt, signal, temperature });
            Object.assign(tokens, used);
            if (!text) throw new LLMError(`${provider.label} returned an empty response. Try again.`);

            let result;
            try {
                result = parse(text);
            } catch (error) {
                throw new LLMError(`${provider.label} returned an answer that couldn't be read. Try again.`, { cause: error });
            }
            console.log(`[LLM] ${agent}: ${provider.name} (${provider.model}) answered`);
            report(true);
            return result;
        } catch (error) {
            const failure = toLLMError(error, provider, signal.aborted);
            console.warn(`[LLM] ${agent}: ${provider.name} (${provider.model}) failed: ${failure.cause?.message || failure.message}`);
            if (failure.isAccountProblem) skippedProviders.add(provider.name);
            failures.push(failure);
            report(false);
        }
    }

    if (!failures.length) throw new LLMError(`Not enough time left for the ${agent}. Try again.`, { status: 504 });
    const messages = [...new Set(failures.map((failure) => failure.message))];
    throw new LLMError(messages.join(" "), { status: failures.at(-1).status });
}
