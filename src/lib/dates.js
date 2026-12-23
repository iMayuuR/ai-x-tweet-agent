const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD in India, which is the day that tweets and stats are filed under. */
export function toDateString(date) {
    return date.toLocaleDateString("en-CA", {
        timeZone: "Asia/Kolkata",
    });
}

export function getTodayDate() {
    return toDateString(new Date());
}

export function getDateDaysAgo(days) {
    return toDateString(new Date(Date.now() - days * DAY_MS));
}
