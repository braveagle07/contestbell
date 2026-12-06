"use client";

import { Info } from "lucide-react";

/** Shown when some platforms are providing estimated data */
export function EstimatedDataBanner({ show }: { show: boolean }) {
  if (!show) return null;

  return (
    <div className="setup-banner flex gap-3 items-start" role="alert">
      <Info
        size={14}
        style={{ color: "var(--amber)", flexShrink: 0, marginTop: 2 }}
        aria-hidden="true"
      />
      <div>
        <p
          className="text-sm font-semibold mb-0.5"
          style={{ color: "var(--text-primary)", fontFamily: "var(--font-heading)" }}
        >
          Some contests show estimated schedules
        </p>
        <p
          className="text-xs leading-relaxed"
          style={{ color: "var(--text-secondary)" }}
        >
          Contests marked{" "}
          <span
            className="badge-estimated"
            style={{ display: "inline", verticalAlign: "middle" }}
          >
            EST.
          </span>{" "}
          use a predicted schedule. Check the contest page for the confirmed time.
        </p>
      </div>
    </div>
  );
}

/** Banner shown when some platforms are temporarily unavailable */
export function PartialOutageBanner({ show }: { show: boolean }) {
  if (!show) return null;

  return (
    <div
      className="setup-banner flex gap-3 items-start"
      role="alert"
      style={{
        borderColor: "var(--border)",
        background: "var(--bg-raised)",
      }}
    >
      <Info
        size={14}
        style={{ color: "var(--text-muted)", flexShrink: 0, marginTop: 2 }}
        aria-hidden="true"
      />
      <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
        Some platforms are temporarily unavailable — showing available data. Refresh to retry.
      </p>
    </div>
  );
}

export function NotifDisclaimer() {
  return (
    <div className="notif-disclaimer flex gap-2.5 items-start">
      <Info
        size={13}
        style={{ color: "var(--text-muted)", flexShrink: 0, marginTop: 2 }}
        aria-hidden="true"
      />
      <p>
        <strong style={{ color: "var(--text-primary)", fontWeight: 600 }}>
          Browser alerts
        </strong>{" "}
        only fire while open;{" "}
        <strong style={{ color: "var(--text-primary)", fontWeight: 600 }}>Web Push</strong>{" "}
        requires a Service Worker + VAPID keys (iOS Safari needs Add to Home Screen).{" "}
        <strong style={{ color: "var(--text-primary)", fontWeight: 600 }}>Calendar / .ics</strong>{" "}
        work anywhere offline.
      </p>
    </div>
  );
}

// Dev-only banner — never rendered in production
export function DevBanner({ message }: { message: string }) {
  if (process.env.NODE_ENV !== "development") return null;
  return (
    <div
      style={{
        background: "#1a0010",
        border: "1px solid #ff00aa",
        borderRadius: 4,
        padding: "8px 12px",
        fontFamily: "monospace",
        fontSize: "0.75rem",
        color: "#ff66cc",
      }}
    >
      [DEV] {message}
    </div>
  );
}
