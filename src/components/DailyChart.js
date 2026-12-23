"use client";

import { useState } from "react";

function formatDay(date) {
    return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** The smallest of 5, 10, 20, 30, 50, 100... that fits the value. */
function niceMax(value) {
    let scale = 1;
    for (;;) {
        for (const step of [5, 10, 20, 30]) {
            if (value <= step * scale) return step * scale;
        }
        scale *= 10;
    }
}

/**
 * Bars per day on one axis. `series` is [{ key, label, color }], and a day's value is day[key].
 * Pointing at, tapping or focusing a day shows its numbers above the chart.
 */
export default function DailyChart({ title, days, series, format = String }) {
    const [activeDate, setActiveDate] = useState(null);
    const max = niceMax(Math.max(0, ...days.flatMap((day) => series.map(({ key }) => day[key]))));
    const active = days.find((day) => day.date === activeDate) || days.at(-1);
    const isToday = active === days.at(-1);

    return (
        <section className="bg-slate-900 border border-slate-700 rounded-xl p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-4">
                <h3 className="font-semibold text-white">{title}</h3>
                <p className="text-sm text-slate-400" aria-live="polite">
                    {isToday ? "Today" : formatDay(active.date)}
                    {series.map(({ key, label, color }) => (
                        <span key={key} className="ml-3 inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: color }} />
                            <strong className="text-white tabular-nums">{format(active[key])}</strong> {label}
                        </span>
                    ))}
                </p>
            </div>

            <div className="flex gap-2">
                <div className="flex flex-col justify-between h-36 -my-2 text-xs leading-4 text-slate-500 text-right tabular-nums" aria-hidden="true">
                    <span>{format(max)}</span>
                    <span>0</span>
                </div>
                <div className="flex-1 min-w-0">
                    <div className="flex h-32 border-t border-b border-slate-700" onMouseLeave={() => setActiveDate(null)}>
                        {days.map((day) => (
                            <button
                                key={day.date}
                                type="button"
                                aria-label={`${formatDay(day.date)}: ${series.map(({ key, label }) => `${format(day[key])} ${label}`).join(", ")}`}
                                onMouseEnter={() => setActiveDate(day.date)}
                                onFocus={() => setActiveDate(day.date)}
                                onClick={() => setActiveDate(day.date)}
                                className={`chart-day flex-1 h-full flex items-end justify-center gap-[2px] px-[1px] ${day.date === activeDate ? "bg-white/10" : ""}`}
                            >
                                {series.map(({ key, color }) => (
                                    <span
                                        key={key}
                                        className="flex-1 max-w-[14px] rounded-t"
                                        style={{
                                            height: `${(day[key] / max) * 100}%`,
                                            minHeight: day[key] ? 2 : 0,
                                            backgroundColor: color,
                                        }}
                                    />
                                ))}
                            </button>
                        ))}
                    </div>
                    <div className="flex justify-between mt-2 text-xs text-slate-500" aria-hidden="true">
                        <span>{formatDay(days[0].date)}</span>
                        <span>Today</span>
                    </div>
                </div>
            </div>
        </section>
    );
}
