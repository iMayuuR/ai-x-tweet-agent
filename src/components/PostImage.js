"use client";

import { useState } from "react";
import { buildCardUrl } from "@/lib/card";

const FILE_NAME = "post-card.png";

async function fetchCard(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`The card answered ${response.status}`);
    return response.blob();
}

/** Phones can hand the picture and the text to the X or Threads app together. */
function canShareImages() {
    const file = new File([""], FILE_NAME, { type: "image/png" });
    return Boolean(navigator.canShare?.({ files: [file] }));
}

/** The picture people will see with the post: the link's own preview, or a card to attach. */
export default function PostImage({ tweet, postText }) {
    const [failedUrl, setFailedUrl] = useState(null);
    const [status, setStatus] = useState("");

    const previewUrl = typeof tweet === "object" ? tweet.imageUrl : null;
    const isPreview = Boolean(previewUrl) && previewUrl !== failedUrl;
    const cardUrl = buildCardUrl(tweet);
    const imageUrl = isPreview ? previewUrl : cardUrl;

    const run = async (action, done) => {
        try {
            await action();
            setStatus(done);
        } catch (error) {
            if (error.name === "AbortError") return; // The share sheet was closed
            console.error("Card image failed:", error);
            setStatus("That didn't work. Use Save and attach the image yourself.");
        }
    };

    const share = () => run(async () => {
        const file = new File([await fetchCard(cardUrl)], FILE_NAME, { type: "image/png" });
        await navigator.share({ files: [file], text: postText });
    }, "");

    // Safari only allows this when the clipboard gets the promise itself.
    const copy = () => run(
        () => navigator.clipboard.write([new ClipboardItem({ "image/png": fetchCard(cardUrl) })]),
        "Image copied. Paste it into your post."
    );

    const buttonClass = "min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-800/50 text-xs font-medium text-slate-300 flex items-center hover:bg-slate-700 hover:text-white transition-colors";

    return (
        <div>
            <a href={imageUrl} target="_blank" rel="noopener noreferrer" title="Open image">
                {/* eslint-disable-next-line @next/next/no-img-element -- images come from any news site */}
                <img
                    src={imageUrl}
                    alt={isPreview ? "Link preview" : "Card for this post"}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => isPreview && setFailedUrl(previewUrl)}
                    className="w-full aspect-[1.91/1] object-cover bg-slate-900"
                />
            </a>
            {!isPreview && (
                <div className="px-5 pt-3">
                    <p role="status" className="text-xs text-slate-400 mb-2">
                        {status || "No preview image found for this link. Attach this card to your post."}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {canShareImages() && (
                            <button type="button" onClick={share} className={buttonClass}>Share with image</button>
                        )}
                        <button type="button" onClick={copy} className={buttonClass}>Copy image</button>
                        <a href={cardUrl} download={FILE_NAME} className={buttonClass}>Save</a>
                    </div>
                </div>
            )}
        </div>
    );
}
