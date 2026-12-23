import { ImageResponse } from "next/og";
import { readCard } from "@/lib/card";

const SIZE = { width: 1200, height: 630 };

function titleSize(title) {
    if (title.length <= 18) return 116;
    if (title.length <= 40) return 84;
    return title.length <= 75 ? 68 : 56;
}

/** Three designs, so that cards in one feed don't all look the same. */
function getLook(look, accent) {
    if (look === "solid") {
        return {
            frame: { backgroundColor: accent, backgroundImage: "linear-gradient(135deg, #ffffff40, #ffffff00)" },
            label: "#0a0a0f", title: "#0a0a0f", text: "#1f2030", footer: "#1f2030", star: "#0a0a0f",
        };
    }
    const dark = { label: accent, title: "#ffffff", text: "#b4b8c5", footer: "#8b90a0", star: "#facc15" };
    if (look === "window") {
        return { ...dark, dots: true, frame: { backgroundColor: "#11131c", border: `6px solid ${accent}` } };
    }
    return {
        ...dark,
        frame: {
            backgroundColor: "#0a0a0f",
            backgroundImage: `radial-gradient(circle at 100% 0%, ${accent}59 0%, ${accent}00 55%)`,
            borderLeft: `16px solid ${accent}`,
        },
    };
}

export async function GET(request) {
    const { title, label, description, host, stars, accent, look } = readCard(new URL(request.url).searchParams);
    const colors = getLook(look, accent);

    return new ImageResponse(
        (
            <div
                style={{
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    padding: "64px 72px",
                    color: colors.title,
                    ...colors.frame,
                }}
            >
                <div style={{ display: "flex", alignItems: "center", fontSize: 34, color: colors.label }}>
                    {colors.dots && ["#f87171", "#facc15", "#34d399"].map((dot) => (
                        <div key={dot} style={{ width: 22, height: 22, borderRadius: 11, marginRight: 12, backgroundColor: dot }} />
                    ))}
                    <div style={{ display: "flex", marginLeft: colors.dots ? 16 : 0 }}>{label}</div>
                </div>

                <div style={{ display: "flex", flexDirection: "column" }}>
                    <div
                        style={{
                            display: "flex",
                            fontSize: titleSize(title),
                            lineHeight: 1.12,
                            letterSpacing: "-0.03em",
                            wordBreak: "break-word",
                        }}
                    >
                        {title}
                    </div>
                    {description && (
                        <div style={{ display: "flex", marginTop: 28, fontSize: 34, lineHeight: 1.4, color: colors.text }}>
                            {description}
                        </div>
                    )}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 32, color: colors.footer }}>
                    <div style={{ display: "flex" }}>{host}</div>
                    {stars && (
                        <div style={{ display: "flex", alignItems: "center", color: colors.title }}>
                            <svg width="36" height="36" viewBox="0 0 24 24" fill={colors.star} style={{ marginRight: 12 }}>
                                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" />
                            </svg>
                            {`${stars} stars`}
                        </div>
                    )}
                </div>
            </div>
        ),
        { ...SIZE, headers: { "Cache-Control": "private, max-age=86400" } }
    );
}
