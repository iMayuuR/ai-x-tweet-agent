import { ImageResponse } from "next/og";
import { readCard } from "@/lib/card";

const SIZE = { width: 1200, height: 630 };

function titleSize(title) {
    if (title.length <= 18) return 116;
    if (title.length <= 40) return 84;
    return title.length <= 75 ? 68 : 56;
}

export async function GET(request) {
    const { title, label, description, host, stars, accent } = readCard(new URL(request.url).searchParams);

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
                    color: "#ffffff",
                    backgroundColor: "#0a0a0f",
                    backgroundImage: `radial-gradient(circle at 100% 0%, ${accent}59 0%, ${accent}00 55%)`,
                    borderLeft: `16px solid ${accent}`,
                }}
            >
                <div style={{ display: "flex", fontSize: 34, color: accent }}>{label}</div>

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
                        <div style={{ display: "flex", marginTop: 28, fontSize: 34, lineHeight: 1.4, color: "#b4b8c5" }}>
                            {description}
                        </div>
                    )}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 32, color: "#8b90a0" }}>
                    <div style={{ display: "flex" }}>{host}</div>
                    {stars && (
                        <div style={{ display: "flex", alignItems: "center", color: "#ffffff" }}>
                            <svg width="36" height="36" viewBox="0 0 24 24" fill="#facc15" style={{ marginRight: 12 }}>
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
