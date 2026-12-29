"use client";

import { useEffect, useState } from "react";
import { CARD_SIZES, buildCardUrl, listCardStyles } from "@/lib/card";

const FILE_NAME = "post-image.png";
const STYLE_NAMES = { poster: "3D poster", readme: "README", link: "Link preview" };
const MIN_PREVIEW_WIDTH = 200; // Smaller ones are tracking pixels or icons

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

/**
 * The picture for the post: one of our own cards to attach, or the link's own preview.
 * Many sites keep X from showing a preview, so a card comes first.
 * `onCard` gets the chosen card once it is ready, or null while the link's preview is chosen.
 */
export default function PostImage({ tweet, postText, onCard }) {
    const [choice, setChoice] = useState(null);
    const [failedUrl, setFailedUrl] = useState(null);
    const [loadedCardUrl, setLoadedCardUrl] = useState(null);
    const [status, setStatus] = useState("");

    const previewUrl = typeof tweet === "object" ? tweet.imageUrl : null;
    const hasPreview = Boolean(previewUrl) && previewUrl !== failedUrl;
    const styles = [...listCardStyles(tweet), ...(hasPreview ? ["link"] : [])];
    const style = styles.includes(choice) ? choice : styles[0];
    const isPreview = style === "link";
    const cardUrl = isPreview ? null : buildCardUrl(tweet, style);
    const imageUrl = isPreview ? previewUrl : cardUrl;

    // Have the card ready before Post is pressed: browsers only allow copying right after a click.
    useEffect(() => {
        onCard(null);
        // Once the card is on screen it is in the browser's cache, so this doesn't draw it again.
        if (!cardUrl || loadedCardUrl !== cardUrl) return undefined;

        let isCurrent = true;
        fetchCard(cardUrl)
            .then((card) => isCurrent && onCard(card))
            .catch((error) => console.error("Card image failed:", error));
        return () => {
            isCurrent = false;
        };
    }, [cardUrl, loadedCardUrl, onCard]);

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

    const canShare = canShareImages();
    const hint = isPreview
        ? "This is the site's own preview. X can't show it for some sites, such as Medium."
        : canShare
            ? "On a phone, Share with image sends the picture and the text together."
            : "Post copies this image, so just paste it into your post.";

    return (
        <div>
            <a href={imageUrl} target="_blank" rel="noopener noreferrer" title="Open image">
                {/* eslint-disable-next-line @next/next/no-img-element -- images come from any news site */}
                <img
                    key={imageUrl}
                    src={imageUrl}
                    alt={isPreview ? "Link preview" : "Image for this post"}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onLoad={({ currentTarget }) => {
                        if (!isPreview) setLoadedCardUrl(cardUrl);
                        // SVGs may have no size of their own
                        else if (currentTarget.naturalWidth > 0 && currentTarget.naturalWidth < MIN_PREVIEW_WIDTH) setFailedUrl(previewUrl);
                    }}
                    onError={() => isPreview && setFailedUrl(previewUrl)}
                    style={{ aspectRatio: isPreview ? "1.91" : `${CARD_SIZES[style].width} / ${CARD_SIZES[style].height}` }}
                    className="w-full object-cover bg-slate-900"
                />
            </a>
            <div className="px-5 pt-3">
                {styles.length > 1 && (
                    <div role="group" aria-label="Image style" className="flex gap-1 p-1 mb-3 bg-slate-900/50 border border-slate-700/50 rounded-lg">
                        {styles.map((name) => (
                            <button
                                key={name}
                                type="button"
                                aria-pressed={name === style}
                                onClick={() => {
                                    setChoice(name);
                                    setStatus("");
                                }}
                                className={`flex-1 min-h-[44px] px-1 rounded-md text-xs font-semibold transition-colors ${name === style ? "bg-slate-700 text-white" : "text-slate-400 hover:text-white"}`}
                            >
                                {STYLE_NAMES[name]}
                            </button>
                        ))}
                    </div>
                )}
                <p role="status" className="text-xs text-slate-400 mb-2">{status || hint}</p>
                {!isPreview && (
                    <div className="flex flex-wrap gap-2">
                        {canShare && (
                            <button type="button" onClick={share} className="min-h-[44px] px-4 rounded-lg bg-white text-black text-xs font-bold flex items-center hover:bg-slate-200 transition-colors">
                                Share with image
                            </button>
                        )}
                        <button type="button" onClick={copy} className={buttonClass}>Copy image</button>
                        <a href={cardUrl} download={FILE_NAME} className={buttonClass}>Save</a>
                    </div>
                )}
            </div>
        </div>
    );
}
