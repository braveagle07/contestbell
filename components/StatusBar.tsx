"use client";

import type { SourceHealthSnapshot } from "@/app/types";
import { useNow } from "@/lib/now";

interface StatusBarProps {
  primary: "ok" | "error" | "no-data";
  supplemental: "ok" | "error" | "unavailable";
  cachedAt: string;
  sourceHealth?: {
    primary: SourceHealthSnapshot;
    supplemental: SourceHealthSnapshot;
  };
}

function formatSavedAge(iso: string | null, nowMs: number | null): string {
  if (!iso || nowMs === null) return "saved recently";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "saved recently";
  const mins = Math.max(0, Math.floor((nowMs - ts) / 60_000));
  if (mins === 0) return "just now";
  if (mins < 60) return `${mins} min old`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h old`;
}

export default function StatusBar({
  primary,
  supplemental,
  cachedAt,
  sourceHealth,
}: StatusBarProps) {
  const nowMs = useNow();
  const cachedMs = Date.parse(cachedAt);

  let updatedText = "Updated recently";
  if (nowMs !== null && Number.isFinite(cachedMs)) {
    const minsAgo = Math.max(0, Math.floor((nowMs - cachedMs) / 60000));
    if (minsAgo === 0) updatedText = "Updated just now";
    else updatedText = `Updated ${minsAgo} min ago`;
  }

  const staleEntries = [sourceHealth?.primary, sourceHealth?.supplemental].filter(
    (s): s is SourceHealthSnapshot => Boolean(s && s.status === "stale")
  );
  const isStale = staleEntries.length > 0;
  const hasFailingWithoutSaved =
    (sourceHealth
      ? sourceHealth.primary.status === "failing" ||
        sourceHealth.supplemental.status === "failing"
      : primary === "error" || supplemental === "error") && !isStale;

  let savedAgeLabel = "";
  if (isStale) {
    const oldestIso = staleEntries[0]?.lastSuccessAt ?? null;
    savedAgeLabel = `Showing saved data (${formatSavedAge(oldestIso, nowMs)})`;
  }

  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5"
      role="status"
      aria-live="polite"
      aria-label="Data status"
    >
      <span
        className="text-[11px] font-mono tabular-nums"
        style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
      >
        {updatedText}
        {isStale ? ` · ${savedAgeLabel}` : hasFailingWithoutSaved ? " · some sources unavailable" : ""}
      </span>
    </div>
  );
}
