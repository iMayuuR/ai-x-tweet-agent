"use client";

import { useState, useEffect, useCallback } from "react";
import { formatCount, formatDuration, shortModelName } from "@/lib/format";

const ENV_TEMPLATE = `# Required: App Authentication Password
AUTH_PASSWORD=your-secret-password

# Required for the daily run
CRON_SECRET=a-long-random-string

# With both keys set, Gemini writes and reworks, FastRouter curates and reviews, and each backs up the other.
# LLM_PROVIDER adds or orders the backups: gemini, fastrouter or custom, separated by commas.
# LLM_PROVIDER=fastrouter,gemini

# Google Gemini
GEMINI_API_KEY=your-gemini-api-key
# GEMINI_MODEL=gemini-3.8-flash

# FastRouter (uses its free models unless you list others)
# FASTROUTER_API_KEY=your-fastrouter-api-key
# FASTROUTER_MODEL=openai/gpt-oss-120b:free,google/gemma4-26b:free

# Any other OpenAI-compatible API
# CUSTOM_LLM_BASE_URL=https://example.com/v1
# CUSTOM_LLM_API_KEY=your-api-key
# CUSTOM_LLM_MODEL=model-id

# Optional: choose the models of one agent, as provider or provider:model, in order
# LLM_CURATOR=fastrouter:openai/gpt-oss-20b:free
# LLM_WRITER=gemini,fastrouter
# LLM_REVIEWER=fastrouter:openai/gpt-oss-120b:free,gemini
# LLM_REWORK=gemini,fastrouter`;

const AGENTS = {
    curator: "Picks the stories",
    writer: "Writes the posts",
    reviewer: "Checks stories and posts with live web data",
    rework: "Fixes or drops what was flagged",
};

const TRIGGER_LABELS = {
    daily: "by the daily run",
    manual: "started by you",
    mcp: "started from Claude",
};

function Card({ title, children }) {
    return (
        <section className="bg-slate-900 border border-slate-700 rounded-xl p-5">
            <h3 className="font-semibold text-white mb-3">{title}</h3>
            {children}
        </section>
    );
}

function Figure({ label, value }) {
    return (
        <div>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-xl font-bold text-white">{value}</dd>
        </div>
    );
}

function LastGeneration({ generation }) {
    if (!generation) {
        return <p className="text-sm text-slate-400">Nothing generated in the last 7 days. Generate a batch to see its tokens and models here.</p>;
    }

    const { at, trigger, postCount, durationMs, inputTokens, outputTokens, error, calls, review } = generation;
    const when = new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    return (
        <>
            <p className="text-sm text-slate-400 mb-4">
                {when}, {TRIGGER_LABELS[trigger] || TRIGGER_LABELS.manual}
            </p>
            {error && <p className="text-sm text-red-400 mb-4">Failed: {error}</p>}
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
                <Figure label="Total tokens" value={formatCount(inputTokens + outputTokens)} />
                <Figure label="In / out" value={`${formatCount(inputTokens)} / ${formatCount(outputTokens)}`} />
                <Figure label="Time" value={formatDuration(durationMs)} />
                <Figure label="Posts" value={postCount} />
            </dl>
            <ul className="text-sm">
                {calls.map((call, index) => (
                    <li key={index} className="flex items-center justify-between gap-3 py-2.5 border-t border-slate-700">
                        <span className="min-w-0">
                            <span className="block font-medium text-white capitalize">{call.agent}</span>
                            <span className="block text-slate-400 break-all">{shortModelName(call.model)}</span>
                        </span>
                        <span className="text-right text-slate-400 tabular-nums flex-shrink-0">
                            {call.ok
                                ? <span className="block text-white">{formatCount(call.inputTokens + call.outputTokens)} tokens</span>
                                : <span className="block text-yellow-400">Failed, next model tried</span>}
                            {formatDuration(call.durationMs)}
                        </span>
                    </li>
                ))}
            </ul>
            {review && <ReviewReport review={review} />}
        </>
    );
}

function ReviewReport({ review: { checked, reworked, dropped } }) {
    return (
        <div className="text-sm border-t border-slate-700 pt-3 mt-0.5">
            <p className="text-white">
                {checked} reviewed, {reworked} reworked, {dropped.length} dropped
            </p>
            {dropped.map(({ title, reason }, index) => (
                <p key={index} className="text-slate-400 mt-2 break-words">
                    <span className="text-slate-300">{title}</span>: {reason}
                </p>
            ))}
        </div>
    );
}

function AgentModels({ agent, models }) {
    const current = models.find((model) => !model.problem);
    const backups = models.filter((model) => !model.problem && model !== current);
    const problems = [...new Set(models.filter((model) => model.problem).map((model) => `${model.label}: ${model.problem}`))];
    return (
        <li className="py-3 border-t border-slate-700 first:border-t-0 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium text-white capitalize">{agent}</span>
                <span className="text-xs text-slate-500">{AGENTS[agent]}</span>
            </div>
            {current && <p className="text-slate-300 break-all mt-1">{current.model}</p>}
            {backups.length > 0 && (
                <p className="text-xs text-slate-500 mt-1">
                    Backups: {backups.map((model) => shortModelName(model.model)).join(", ")}
                </p>
            )}
            {problems.map((problem) => <p key={problem} className="text-xs text-yellow-400 mt-1">{problem}</p>)}
        </li>
    );
}

export default function SettingsView() {
    const [config, setConfig] = useState(null);
    const [error, setError] = useState(null);
    const [copyLabel, setCopyLabel] = useState("Copy template");

    const fetchConfig = useCallback(async () => {
        setError(null);
        try {
            const res = await fetch("/api/config");
            const json = await res.json();
            if (!json.success) throw new Error(json.error || "Failed to load settings");
            setConfig(json.config);
        } catch (err) {
            setError(err.message);
        }
    }, []);

    useEffect(() => {
        fetchConfig();
    }, [fetchConfig]);

    async function copyTemplate() {
        try {
            await navigator.clipboard.writeText(ENV_TEMPLATE);
            setCopyLabel("Copied");
        } catch {
            setCopyLabel("Couldn't copy, select the text instead");
        }
        setTimeout(() => setCopyLabel("Copy template"), 2000);
    }

    if (error) {
        return (
            <div className="text-center py-12">
                <p className="text-red-400 mb-4">{error}</p>
                <button onClick={fetchConfig} className="btn btn-generate">Retry</button>
            </div>
        );
    }

    if (!config) {
        return (
            <div className="loading-container">
                <div className="loading-spinner" />
                <p className="loading-text">Loading settings...</p>
            </div>
        );
    }

    const providers = [...new Set(config.llm.flatMap(({ models }) => models.filter((model) => !model.problem).map((model) => model.label)))];

    return (
        <div className="space-y-4 fade-in">
            <h2 className="text-2xl font-bold text-white">Settings</h2>

            <Card title="Last generation">
                <LastGeneration generation={config.lastGeneration} />
            </Card>

            <Card title="AI provider and models">
                <p className="text-sm text-slate-400 mb-4">
                    {providers.length ? `Using ${providers.join(" and ")}.` : "No AI provider is ready yet."} Each agent
                    starts with its first model and moves to a backup when that fails.
                </p>
                <ul className="text-sm">
                    {config.llm.map((entry) => <AgentModels key={entry.agent} {...entry} />)}
                </ul>
            </Card>

            <Card title="Posting">
                <p className="text-sm text-slate-400">
                    The Post button opens X or Threads with the text filled in, and you press Post there. No API key or paid plan is needed.
                </p>
            </Card>

            <details className="bg-slate-900 border border-slate-700 rounded-xl p-5">
                <summary className="font-semibold text-white cursor-pointer">Environment variables</summary>
                <p className="text-sm text-slate-400 my-3">
                    Keys and models are set in Vercel, under Settings, Environment Variables. Redeploy after a change.
                </p>
                <button onClick={copyTemplate} className="px-4 py-2 bg-white text-black rounded-lg text-sm font-semibold">
                    {copyLabel}
                </button>
                <pre className="mt-4 p-4 bg-black rounded-lg border border-slate-700 overflow-x-auto text-xs text-slate-300 font-mono">
                    {ENV_TEMPLATE}
                </pre>
            </details>
        </div>
    );
}
