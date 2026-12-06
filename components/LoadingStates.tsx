"use client";

import { RefreshCw } from "lucide-react";

// ─── Skeleton rows for timetable ───────────────────────────────────────────────
function SkeletonRow() {
  return (
    <div
      className="contest-row"
      aria-hidden="true"
      style={{ borderTopColor: "var(--border)" }}
    >
      <div className="row-name py-2">
        <span className="skeleton" style={{ width: 20, height: 20, borderRadius: 4, flexShrink: 0 }} />
        <div style={{ flex: 1 }}>
          <span className="skeleton block mb-1.5" style={{ width: 60, height: 10 }} />
          <span className="skeleton block" style={{ width: "70%", height: 13 }} />
        </div>
      </div>
      <div className="row-time">
        <span className="skeleton block mb-1" style={{ width: 70, height: 10 }} />
        <span className="skeleton block" style={{ width: 60, height: 13 }} />
      </div>
      <div className="row-countdown">
        <span className="skeleton" style={{ width: 80, height: 13, display: "block" }} />
      </div>
      <div className="row-duration">
        <span className="skeleton" style={{ width: 36, height: 13, display: "block" }} />
      </div>
      <div className="row-actions gap-1">
        {[0, 1, 2, 3].map(i => (
          <span key={i} className="skeleton" style={{ width: 28, height: 28, borderRadius: 4 }} />
        ))}
      </div>
    </div>
  );
}

// ─── Skeleton card for mobile ─────────────────────────────────────────────────
function SkeletonCard() {
  return (
    <div
      className="contest-card-mobile"
      aria-hidden="true"
      style={{ opacity: 0.7 }}
    >
      <div className="flex items-center gap-2 mb-2">
        <span className="skeleton" style={{ width: 20, height: 20, borderRadius: 4 }} />
        <span className="skeleton" style={{ width: 60, height: 10 }} />
      </div>
      <span className="skeleton block mb-2" style={{ width: "80%", height: 14 }} />
      <div className="flex justify-between mb-2">
        <span className="skeleton" style={{ width: 80, height: 28 }} />
        <span className="skeleton" style={{ width: 70, height: 28 }} />
      </div>
      <div className="flex gap-2">
        <span className="skeleton" style={{ width: 60, height: 30, borderRadius: 4 }} />
        <span className="skeleton" style={{ width: 48, height: 30, borderRadius: 4 }} />
        <span className="skeleton" style={{ width: 48, height: 30, borderRadius: 4 }} />
      </div>
    </div>
  );
}

// ─── Full section skeleton ────────────────────────────────────────────────────
export function SectionSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div>
      {/* Section header skeleton */}
      <div className="section-header">
        <span className="skeleton" style={{ width: 60, height: 10 }} />
        <span className="skeleton" style={{ width: 24, height: 18, borderRadius: 99 }} />
      </div>
      <div className="amber-rule" style={{ opacity: 0.3 }} />

      {/* Desktop rows */}
      <div className="timetable-view">
        {Array.from({ length: count }).map((_, i) => (
          <SkeletonRow key={i} />
        ))}
      </div>
      {/* Mobile cards */}
      <div className="mobile-view space-y-3 pt-3">
        {Array.from({ length: count }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    </div>
  );
}

// ─── Loading spinner (centre page) ────────────────────────────────────────────
export function LoadingSpinner() {
  return (
    <div
      className="flex flex-col items-center justify-center py-24 gap-4"
      role="status"
      aria-label="Loading contests"
    >
      <RefreshCw
        size={24}
        style={{ color: "var(--amber)", animation: "spin 1s linear infinite" }}
        aria-hidden="true"
      />
      <p
        className="text-sm font-mono"
        style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
      >
        Fetching contests...
      </p>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

// ─── Error state ──────────────────────────────────────────────────────────────
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      className="flex flex-col items-center justify-center py-24 gap-5"
      role="alert"
    >
      <div
        className="font-mono text-4xl"
        style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
      >
        ERR
      </div>
      <div className="text-center">
        <p
          className="font-semibold mb-1"
          style={{ color: "var(--text-primary)", fontFamily: "var(--font-heading)" }}
        >
          Failed to load contests
        </p>
        <p
          className="text-sm font-mono"
          style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
        >
          {message}
        </p>
      </div>
      <button className="btn-magnetic" onClick={onRetry}>
        <RefreshCw size={13} />
        Retry
      </button>
    </div>
  );
}
