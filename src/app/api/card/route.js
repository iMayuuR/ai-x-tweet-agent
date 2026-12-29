import fs from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { CARD_SIZES, readCard } from "@/lib/card";

const AVATAR_TIMEOUT_MS = 3000;
const NAVY = "#101a33";
const LIGHT = "#fff6e6";
const SUBLINE_COLORS = { robot: NAVY, toolbox: NAVY, laptop: NAVY, megaphone: LIGHT, easel: LIGHT, lock: LIGHT, chip: LIGHT, rocket: LIGHT };

const files = new Map();

function readAsset(...names) {
    const key = names.join("/");
    if (!files.has(key)) {
        const file = fs.readFile(path.join(process.cwd(), "src/assets", ...names));
        file.catch(() => files.delete(key));
        files.set(key, file);
    }
    return files.get(key);
}

const toDataUrl = (type, bytes) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;

/** The repo owner's picture, or null, and then the card shows a letter. */
async function loadAvatar(owner) {
    try {
        const response = await fetch(`https://github.com/${encodeURIComponent(owner)}.png?size=240`, {
            signal: AbortSignal.timeout(AVATAR_TIMEOUT_MS),
        });
        const type = response.headers.get("content-type") || "";
        return response.ok && /^image\/(png|jpeg|gif)/.test(type) ? toDataUrl(type, await response.arrayBuffer()) : null;
    } catch {
        return null;
    }
}

function headlineSize(text) {
    const longestWord = Math.max(...text.split(" ").map((word) => word.length));
    const size = text.length <= 14 ? 132 : text.length <= 30 ? 100 : text.length <= 50 ? 76 : 64;
    return Math.min(size, Math.floor(920 / (longestWord * 0.6)));
}

/** One line only: the stars of the scene start right below it. */
const sublineSize = (text) => Math.min(44, Math.floor(950 / (text.length * 0.5)));

function Star({ size, color }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" />
        </svg>
    );
}

/** A 3D scene under a big headline. */
async function drawPoster({ scene, headline, subline, stars, site }) {
    const background = toDataUrl("image/jpeg", await readAsset("scenes", `${scene}.jpg`));
    const { width, height } = CARD_SIZES.poster;
    return (
        <div style={{ width: "100%", height: "100%", display: "flex", fontFamily: "Inter" }}>
            {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- drawn into a picture */}
            <img src={background} width={width} height={height} style={{ position: "absolute", top: 0, left: 0 }} />
            <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", padding: "50px 60px 62px" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "center",
                            fontSize: headlineSize(headline),
                            fontWeight: 800,
                            lineHeight: 1.04,
                            letterSpacing: "-0.045em",
                            color: "#ffffff",
                            textShadow: "0 6px 22px rgba(10, 25, 60, 0.35)",
                            textWrap: "balance",
                        }}
                    >
                        {headline}
                    </div>
                    {subline && (
                        <div style={{ display: "flex", justifyContent: "center", marginTop: 18, fontSize: sublineSize(subline), whiteSpace: "nowrap", fontWeight: 700, fontStyle: "italic", lineHeight: 1.15, letterSpacing: "-0.03em", color: SUBLINE_COLORS[scene] }}>
                            {subline}
                        </div>
                    )}
                </div>
                <div style={{ display: "flex", alignItems: "center", padding: "15px 32px", borderRadius: 40, backgroundColor: "rgba(255, 255, 255, 0.95)", fontSize: 27, fontWeight: 800, letterSpacing: "-0.02em", color: "#16181d" }}>
                    {stars && <Star size={28} color="#f5a623" />}
                    <div style={{ display: "flex", margin: stars ? "0 14px 0 8px" : "0 14px 0 0" }}>
                        {`${stars ? `${stars} on GitHub` : site || "AI news"} · Save this`}
                    </div>
                    <svg width="20" height="26" viewBox="0 0 20 26" fill="#e2683c"><path d="M3 0h14a3 3 0 0 1 3 3v23l-10-7-10 7V3a3 3 0 0 1 3-3z" /></svg>
                </div>
            </div>
        </div>
    );
}

function Badge({ label, value, color, dark }) {
    return (
        <div style={{ display: "flex", margin: "0 7px", fontSize: 24, color: "#ffffff" }}>
            <div style={{ display: "flex", padding: "5px 11px", backgroundColor: "#2b3340" }}>{label}</div>
            <div style={{ display: "flex", padding: "5px 11px", backgroundColor: color, color: dark ? "#11151c" : "#ffffff" }}>{value}</div>
        </div>
    );
}

/** The top of the repo's README, in a dark window on a soft gradient. */
async function drawReadme({ owner, name, description, details, stars, forks, license }) {
    const avatar = await loadAvatar(owner);
    const tab = { display: "flex", alignItems: "center", height: "100%", padding: "0 30px", color: "#e6edf3" };
    return (
        <div
            style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "Inter",
                backgroundImage: "linear-gradient(60deg, #2b2e36 0%, #6d7076 45%, #d5d7db 75%, #eceef1 100%)",
            }}
        >
            <div style={{ width: 1090, display: "flex", flexDirection: "column", borderRadius: 30, border: "2px solid #6b717c", backgroundColor: "#0d1117", color: "#f0f6fc", overflow: "hidden", boxShadow: "0 34px 80px rgba(0, 0, 0, 0.5)" }}>
                <div style={{ display: "flex", alignItems: "center", height: 66, fontSize: 24, borderBottom: "2px solid #30363d" }}>
                    <div style={{ ...tab, fontWeight: 800, borderBottom: "4px solid #f78166" }}>README</div>
                    {license && <div style={tab}>{`${license} license`}</div>}
                    <div style={{ ...tab, marginLeft: "auto", color: "#8b949e" }}>{`${owner}/${name}`.length <= 44 ? `${owner}/${name}` : owner}</div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "34px 44px 46px" }}>
                    {avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- drawn into a picture
                        <img src={avatar} width={124} height={124} style={{ borderRadius: 28 }} />
                    ) : (
                        <div style={{ width: 124, height: 124, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 28, backgroundColor: "#f0f6fc", color: "#e2683c", fontSize: 78, fontWeight: 800 }}>
                            {name[0].toUpperCase()}
                        </div>
                    )}
                    <div style={{ display: "flex", marginTop: 24, fontSize: Math.min(68, Math.floor(1000 / (name.length * 0.6))), fontWeight: 800, letterSpacing: "-0.03em" }}>{name}</div>
                    <div style={{ width: "100%", height: 2, margin: "20px 0 26px", backgroundColor: "#30363d" }} />
                    {description && (
                        <div style={{ display: "flex", justifyContent: "center", textAlign: "center", fontSize: 32, fontWeight: 800, lineHeight: 1.35, textWrap: "balance" }}>{description}</div>
                    )}
                    <div style={{ display: "flex", marginTop: 26 }}>
                        {stars && <Badge label="stars" value={stars} color="#f7c928" dark />}
                        {forks && <Badge label="forks" value={forks} color="#1f8fff" />}
                        {license && <Badge label="license" value={license} color="#1fa74f" />}
                        <Badge label="source" value="GitHub" color="#6e7681" />
                    </div>
                    {details && (
                        <div style={{ display: "flex", width: "100%", marginTop: 34, fontSize: 28, fontWeight: 500, lineHeight: 1.5, color: "#d1d9e0" }}>{details}</div>
                    )}
                </div>
            </div>
        </div>
    );
}

export async function GET(request) {
    const card = readCard(new URL(request.url).searchParams);
    const [medium, bold, italic, picture] = await Promise.all([
        readAsset("fonts", "inter-latin-500-normal.woff"),
        readAsset("fonts", "inter-latin-800-normal.woff"),
        readAsset("fonts", "inter-latin-700-italic.woff"),
        card.style === "readme" ? drawReadme(card) : drawPoster(card),
    ]);
    return new ImageResponse(picture, {
        ...CARD_SIZES[card.style],
        fonts: [
            { name: "Inter", data: medium, weight: 500, style: "normal" },
            { name: "Inter", data: bold, weight: 800, style: "normal" },
            { name: "Inter", data: italic, weight: 700, style: "italic" },
        ],
        headers: { "Cache-Control": "private, max-age=86400" },
    });
}
