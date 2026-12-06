import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { connection } from "next/server";
import { findContestBySlug } from "@/lib/contest-slug";
import { getContestsSnapshot } from "@/lib/contest-service";
import { formatDisplayTime, formatDuration } from "@/lib/utils";

export const alt = "ContestBell contest schedule card";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const soraBoldPromise = readFile(
  join(process.cwd(), "node_modules/@fontsource/sora/files/sora-latin-700-normal.woff")
);
const soraRegularPromise = readFile(
  join(process.cwd(), "node_modules/@fontsource/sora/files/sora-latin-400-normal.woff")
);

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;

  let contest = undefined;
  try {
    const snapshot = await getContestsSnapshot();
    contest = findContestBySlug(snapshot.contests, slug);
  } catch {
    // Fall back to branded card when snapshot lookup fails
  }

  const [soraBold, soraRegular] = await Promise.all([
    soraBoldPromise,
    soraRegularPromise,
  ]);

  const title = contest ? contest.name : "Contest Schedule & Countdown";
  const platform = contest ? contest.platform : "ContestBell";
  const subtitle = contest
    ? `${formatDisplayTime(contest.startMs, "Asia/Kolkata")} · ${formatDuration(contest.durationSec)}`
    : "Live competitive programming countdowns";
  const badgeText = contest?.confidence === "estimated" ? "ESTIMATED" : contest?.kind.toUpperCase() ?? "SCHEDULE";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#0E1116",
          color: "#FAF7F0",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          fontFamily: "Sora",
          borderTop: "8px solid #FFC145",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, fontWeight: 700 }}>
            <span style={{ color: "#FAF7F0" }}>Contest</span>
            <span style={{ color: "#FFC145" }}>Bell</span>
          </div>
          <div
            style={{
              fontSize: 18,
              fontWeight: 700,
              color: "#FFC145",
              border: "1px solid rgba(255,193,69,0.45)",
              background: "rgba(255,193,69,0.12)",
              padding: "8px 18px",
              borderRadius: 6,
            }}
          >
            {badgeText}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: "rgba(250,247,240,0.68)",
              textTransform: "uppercase",
              letterSpacing: "0.1em",
            }}
          >
            {platform}
          </div>
          <div
            style={{
              fontSize: 54,
              fontWeight: 700,
              lineHeight: 1.12,
              color: "#FAF7F0",
            }}
          >
            {title}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.12)",
            paddingTop: 24,
            fontSize: 24,
            color: "rgba(250,247,240,0.85)",
          }}
        >
          <span>{subtitle}</span>
          <span style={{ color: "#FFC145", fontWeight: 700 }}>contestbell</span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Sora", data: soraRegular, weight: 400, style: "normal" },
        { name: "Sora", data: soraBold, weight: 700, style: "normal" },
      ],
    }
  );
}
