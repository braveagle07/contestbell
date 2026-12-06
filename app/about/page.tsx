"use client";

import Image from "next/image";
import Link from "next/link";

export default function AboutPage() {
  return (
    <div style={{ minHeight: "100dvh", background: "var(--bg)" }}>
      <header className="site-header" role="banner">
        <div className="container flex items-center gap-4 safe-x" style={{ height: 56 }}>
          <Link href="/" aria-label="ContestBell — home" className="bell-logo flex-shrink-0">
            <Image
              src="/logos/brand/logo-dark.png"
              alt="ContestBell"
              width={140}
              height={32}
              priority
              style={{ height: 30, width: "auto" }}
            />
          </Link>
        </div>
      </header>

      <main className="container safe-x" style={{ paddingTop: 48, paddingBottom: 64, maxWidth: 720 }}>
        <h1 className="h1" style={{ marginBottom: 8 }}>About ContestBell</h1>
        <p className="mono-sm" style={{ color: "var(--text-muted)", marginBottom: 40 }}>
          Never miss a contest. Zero excuses.
        </p>

        <section style={{ marginBottom: 40 }}>
          <h2
            style={{
              fontFamily: "var(--font-heading)",
              fontSize: "0.8125rem",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "var(--text-muted)",
              marginBottom: 16,
            }}
          >
            What is ContestBell?
          </h2>
          <p style={{ color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: 12 }}>
            ContestBell is a free, open-source tracker for competitive programming contests across the
            major platforms. Live countdowns, calendar reminders, timezone support — so you can focus
            on coding, not scheduling.
          </p>
        </section>

        <section style={{ marginBottom: 40 }}>
          <h2
            style={{
              fontFamily: "var(--font-heading)",
              fontSize: "0.8125rem",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "var(--text-muted)",
              marginBottom: 16,
            }}
          >
            Data Sources
          </h2>
          <p style={{ color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: 12 }}>
            Contest data is aggregated from:
          </p>
          <ul
            style={{
              paddingLeft: 20,
              color: "var(--text-secondary)",
              lineHeight: 1.8,
              fontFamily: "var(--font-mono)",
              fontSize: "0.875rem",
            }}
          >
            <li>
              <a
                href="https://codeforces.com/api/contest.list"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--amber)", textDecoration: "underline" }}
              >
                Codeforces API
              </a>{" "}
              — official public API for Codeforces contests
            </li>
            <li>
              <a
                href="https://clist.by"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--amber)", textDecoration: "underline" }}
              >
                Clist.by
              </a>{" "}
              — aggregates contests from 100+ platforms
            </li>
            <li>
              Estimated schedules — generated locally when live data is unavailable
            </li>
          </ul>
          <p style={{ color: "var(--text-muted)", fontSize: "0.8125rem", marginTop: 12, fontFamily: "var(--font-mono)" }}>
            All timestamps are fetched in UTC and displayed in your chosen timezone.
          </p>
        </section>

        <section style={{ marginBottom: 40 }}>
          <h2
            style={{
              fontFamily: "var(--font-heading)",
              fontSize: "0.8125rem",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "var(--text-muted)",
              marginBottom: 16,
            }}
          >
            Privacy
          </h2>
          <p style={{ color: "var(--text-secondary)", lineHeight: 1.7 }}>
            No account required. No tracking cookies. Attendance streaks and preferences are stored
            only in your browser&apos;s localStorage. Timezone is auto-detected from your device — no
            geolocation or IP lookup is ever used.
          </p>
        </section>

        <div style={{ marginTop: 40, paddingTop: 24, borderTop: "1px solid var(--border)" }}>
          <Link
            href="/"
            className="btn-magnetic"
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            ← Back to contests
          </Link>
        </div>
      </main>
    </div>
  );
}
