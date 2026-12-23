import { generateTweets } from "./agents";
import { cacheTweets } from "./cache";
import { recordGeneration } from "./stats";

/** Generate a batch, save it and record its time, models and tokens, also when it fails. */
export async function runGeneration({ trigger, avoidTweets }) {
    const startedAt = Date.now();
    const calls = [];
    let review = null;
    const record = (outcome) => recordGeneration({ trigger, startedAt, calls, review, ...outcome });

    let cached;
    try {
        const tweets = await generateTweets({
            avoidTweets,
            onCall: (call) => calls.push(call),
            onReview: (report) => { review = report; },
        });
        cached = await cacheTweets(tweets);
    } catch (error) {
        await record({ postCount: 0, error: error.message });
        throw error;
    }
    await record({ postCount: cached.tweets.length });
    return cached;
}
