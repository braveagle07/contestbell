"use client";

import useSWR from "swr";
import { Bookmark, CheckCircle2, ExternalLink, FileCode2 } from "lucide-react";
import type { Contest } from "@/app/types";
import type { PreviousContestsResult } from "@/lib/previous-contests";
import { useClientPrefs } from "@/lib/use-contests";
import { formatDateOnly } from "@/lib/utils";
import PlatformLogo from "./PlatformLogo";

interface PracticeBeforeListProps {
  contest: Contest;
  tz: string;
  compact?: boolean;
  onDarkSurface?: boolean;
}

async function prevFetcher(url: string): Promise<PreviousContestsResult> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as PreviousContestsResult;
}

export default function PracticeBeforeList({
  contest,
  tz,
  compact = false,
  onDarkSurface = false,
}: PracticeBeforeListProps) {
  const { prevContestStatuses, setPrevContestStatus } = useClientPrefs();

  const query = new URLSearchParams({
    platform: contest.platform,
    name: contest.name,
    contestId: contest.id,
    startMs: String(contest.startMs),
  }).toString();

  const { data, error, isLoading } = useSWR<PreviousContestsResult>(
    `/api/previous-contests?${query}`,
    prevFetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60_000,
    }
  );

  return (
    <section
      className={compact ? "w-full text-left" : "detail-stat-card"}
      style={
        compact
          ? {
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border)",
              background: onDarkSurface ? "var(--focus-panel)" : "var(--bg-raised)",
              padding: "16px 20px",
            }
          : undefined
      }
      aria-label="Practice before this contest"
    >
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <div>
          <h2 className="detail-stat-label !mb-0">Practice before this contest</h2>
          {data?.seriesLabel && (
            <p className="text-[11px] font-mono mt-0.5" style={{ color: "var(--text-muted)" }}>
              Latest {data.items.length} completed {data.seriesLabel} rounds
            </p>
          )}
        </div>
      </div>

      {isLoading && (
        <div className="space-y-2.5" aria-busy="true" aria-label="Loading previous contests">
          <div className="skeleton h-12 w-full" />
          <div className="skeleton h-12 w-full" />
          <div className="skeleton h-12 w-full" />
        </div>
      )}

      {error && !isLoading && (
        <p className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
          Unable to load recent {contest.platform} rounds right now.
        </p>
      )}

      {!isLoading && !error && data && (!data.supported || data.items.length === 0) && (
        <p className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
          {data.message ?? `Previous contests not available for ${contest.platform}.`}
        </p>
      )}

      {!isLoading && !error && data && data.supported && data.items.length > 0 && (
        <ul className="space-y-2.5">
          {data.items.map((item) => {
            const st = prevContestStatuses[item.id];
            const isPracticed = Boolean(st?.practiced);
            const isSaved = Boolean(st?.savedForLater);
            const statusLabel = isPracticed
              ? "Practiced"
              : isSaved
              ? "Saved"
              : "Not started";

            return (
              <li
                key={item.id}
                className="p-3 rounded-md border flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:min-h-[72px]"
                style={{
                  borderColor: isPracticed ? "var(--live-border)" : "var(--border)",
                  background: "var(--bg-overlay)",
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <PlatformLogo platform={item.platform} size={28} />
                  <div className="min-w-0 flex-1">
                    <p
                      className="text-xs sm:text-sm font-semibold leading-snug truncate"
                      title={item.title}
                      style={{ color: "var(--text-primary)", fontFamily: "var(--font-heading)" }}
                    >
                      {item.title}
                    </p>
                    <p
                      className="text-[11px] font-mono mt-0.5 flex items-center gap-2 whitespace-nowrap overflow-hidden text-ellipsis"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span>{formatDateOnly(item.startMs, tz)}</span>
                      <span>&middot;</span>
                      <span>
                        {item.series}
                        {item.isFallback ? " (other division)" : ""}
                      </span>
                      <span>&middot;</span>
                      <span
                        style={{
                          color: isPracticed
                            ? "var(--live-text)"
                            : isSaved
                            ? "var(--text-amber)"
                            : "var(--text-muted)",
                          fontWeight: isPracticed || isSaved ? 600 : 400,
                        }}
                      >
                        {statusLabel}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap flex-shrink-0">
                  <a
                    href={item.contestUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-ghost !text-[11px] !px-2.5 !py-1 !min-h-[28px]"
                  >
                    <ExternalLink size={11} aria-hidden="true" />
                    <span>Open contest</span>
                  </a>

                  {item.problemsUrl && (
                    <a
                      href={item.problemsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-ghost !text-[11px] !px-2.5 !py-1 !min-h-[28px]"
                    >
                      <FileCode2 size={11} aria-hidden="true" />
                      <span>Open problems</span>
                    </a>
                  )}

                  <button
                    type="button"
                    aria-pressed={isPracticed}
                    onClick={() =>
                      setPrevContestStatus(item.id, {
                        platform: item.platform,
                        contestName: item.title,
                        practiced: !isPracticed,
                      })
                    }
                    className="chip !text-[11px] !px-2.5 !py-1 !min-h-[28px]"
                    style={
                      isPracticed
                        ? {
                            background: "var(--live-bg)",
                            borderColor: "var(--live-border)",
                            color: "var(--live-text)",
                            fontWeight: 600,
                          }
                        : undefined
                    }
                  >
                    <CheckCircle2 size={11} aria-hidden="true" />
                    <span>{isPracticed ? "Practiced" : "Mark practiced"}</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={isSaved}
                    onClick={() =>
                      setPrevContestStatus(item.id, {
                        platform: item.platform,
                        contestName: item.title,
                        savedForLater: !isSaved,
                      })
                    }
                    className="chip !text-[11px] !px-2.5 !py-1 !min-h-[28px]"
                    style={
                      isSaved
                        ? {
                            background: "var(--amber-glow)",
                            borderColor: "var(--border-amber)",
                            color: "var(--text-amber)",
                            fontWeight: 600,
                          }
                        : undefined
                    }
                  >
                    <Bookmark size={11} aria-hidden="true" />
                    <span>{isSaved ? "Saved" : "Save for later"}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
