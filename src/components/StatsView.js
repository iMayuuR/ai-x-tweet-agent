"use client";

import { useState, useEffect, useCallback } from "react";
import DailyChart from "@/components/DailyChart";
import { formatCount, formatDuration, shortModelName } from "@/lib/format";

const RANGES = [7, 14, 30];
const POST_SERIES = [
    { key: "generated", label: "written", color: "var(--chart-1)" },
    { key: "posted", label: "posted", color: "var(--chart-2)" },
];
const TOKEN_SERIES = [{ key: "tokens", label: "tokens", color: "var(--chart-1)" }];

function Tile({ label, value, note }) {
    return (
        <div className="bg-slate-900 border border-slate-700 rounded-xl p-4">
            <div className="text-sm text-slate-400">{label}</div>
            <div className="text-3xl font-bold text-white mt-1">{value}</div>
            <div className="text-xs text-slate-500 mt-1">{note}</div>
        </div>
    );
}

export default function StatsView() {
    const [stats, setStats] = useState(null);
    const [error, setError] = useState(null);
    const [days, setDays] = useState(14);

    const fetchStats = useCallback(async () => {
        setError(null);
        try {
            const res = await fetch(`/api/stats?days=${days}`);
            const json = await res.json();
            if (!json.success) throw new Error(json.error || "Failed to load stats");
            setStats(json.stats);
        } catch (err) {
            setError(err.message);
        }
    }, [days]);

    useEffect(() => {
        fetchStats();
    }, [fetchStats]);

    async function handleReset() {
        if (!confirm("Reset all statistics? This can't be undone.")) return;
        try {
            const res = await fetch("/api/stats", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ confirm: true }),
            });
            const json = await res.json();
            if (!json.success) throw new Error(json.error || "Failed to reset stats");
            await fetchStats();
        } catch (err) {
            setError(err.message);
        }
    }

    if (error) {
        return (
            <div className="text-center py-12">
                <p className="text-red-400 mb-4">{error}</p>
                <button onClick={fetchStats} className="btn btn-generate">Retry</button>
            </div>
        );
    }

    if (!stats) {
        return (
            <div className="loading-container">
                <div className="loading-spinner" />
                <p className="loading-text">Loading statistics...</p>
            </div>
        );
    }

    const { today, week, generations, models, platforms, totalPosts } = stats;
    const succeeded = generations.total - generations.failed;

    return (
        <div className="space-y-4 fade-in">
            <div className="flex flex-wrap justify-between items-center gap-3">
                <h2 className="text-2xl font-bold text-white">Stats</h2>
                <div role="group" aria-label="Days in the charts" className="flex gap-1 p-1 bg-slate-900 border border-slate-700 rounded-lg">
                    {RANGES.map((range) => (
                        <button
                            key={range}
                            aria-pressed={days === range}
                            onClick={() => setDays(range)}
                            className={`px-3 py-1.5 rounded-md text-sm font-semibold ${days === range ? "bg-white text-black" : "text-slate-400 hover:text-white"}`}
                        >
                            {range} days
                        </button>
                    ))}
                </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Tile label="Written today" value={formatCount(today.generated)} note={`${formatCount(week.generated)} in 7 days`} />
                <Tile label="Posted today" value={formatCount(today.posted)} note={`${formatCount(week.posted)} in 7 days`} />
                <Tile label="Tokens today" value={formatCount(today.tokens)} note={`${formatCount(week.tokens)} in 7 days`} />
                <Tile
                    label="Average time"
                    value={generations.averageMs === null ? "-" : formatDuration(generations.averageMs)}
                    note="per generation, 7 days"
                />
            </div>

            <DailyChart title="Posts per day" days={stats.days} series={POST_SERIES} />
            <DailyChart title="Tokens per day" days={stats.days} series={TOKEN_SERIES} format={formatCount} />

            <section className="bg-slate-900 border border-slate-700 rounded-xl p-5">
                <h3 className="font-semibold text-white">Models, last 7 days</h3>
                {models.length === 0 ? (
                    <p className="text-sm text-slate-400 mt-2">Generate a batch and the models it used show up here.</p>
                ) : (
                    <>
                        <p className="text-sm text-slate-400 mt-1 mb-3">
                            {succeeded} of {generations.total} generations worked. A model that fails is replaced by the next one.
                        </p>
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-xs text-slate-500 text-right">
                                    <th scope="col" className="font-medium text-left pb-2">Model</th>
                                    <th scope="col" className="font-medium pb-2">Calls</th>
                                    <th scope="col" className="font-medium pb-2">Failed</th>
                                    <th scope="col" className="font-medium pb-2">Tokens</th>
                                </tr>
                            </thead>
                            <tbody>
                                {models.map(({ provider, model, calls, failed, tokens }) => (
                                    <tr key={`${provider}:${model}`} className="border-t border-slate-700 text-right text-slate-300 tabular-nums">
                                        <th scope="row" className="py-2.5 pr-2 text-left font-medium text-white break-all">
                                            {shortModelName(model)}
                                            <span className="block text-xs font-normal text-slate-500">{provider}</span>
                                        </th>
                                        <td>{calls}</td>
                                        <td className={failed ? "text-yellow-400" : ""}>{failed}</td>
                                        <td>{formatCount(tokens)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </>
                )}
            </section>

            <section className="bg-slate-900 border border-slate-700 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="font-semibold text-white">{totalPosts} posted in total</h3>
                    <p className="text-sm text-slate-400 mt-1">{platforms.x} on X, {platforms.threads} on Threads</p>
                </div>
                <button
                    onClick={handleReset}
                    className="px-4 py-2 border border-red-500/30 text-red-400 rounded-lg hover:bg-red-500/10 transition-colors text-sm font-medium"
                >
                    Reset stats
                </button>
            </section>
        </div>
    );
}
