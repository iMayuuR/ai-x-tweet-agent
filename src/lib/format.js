/** 950 -> "950", 12400 -> "12.4K" */
export function formatCount(value) {
    return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value || 0);
}

/** 7340 -> "7.3s" */
export function formatDuration(ms) {
    return `${((ms || 0) / 1000).toFixed(1)}s`;
}

/** "openai/gpt-oss-120b:free" -> "gpt-oss-120b" */
export function shortModelName(model) {
    return (model || "").split("/").pop().replace(/:free$/, "");
}
