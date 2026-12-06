import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://contestbell.vercel.app"),
  title: "ContestBell — Never Miss a Contest",
  description:
    "Track upcoming competitive programming contests from Codeforces, LeetCode, CodeChef, AtCoder and more. Live countdowns, calendar reminders, zero excuses.",
  keywords: [
    "competitive programming",
    "coding contest",
    "Codeforces",
    "LeetCode",
    "CodeChef",
    "AtCoder",
    "contest reminder",
  ],
  authors: [{ name: "ContestBell" }],
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ContestBell",
  },
  openGraph: {
    title: "ContestBell — Never Miss a Contest",
    description:
      "Every major coding contest, one place. Live countdowns. Calendar reminders. Zero excuses.",
    type: "website",
    images: ["/brand/logo-dark.png"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)",  color: "#0E1116" },
    { media: "(prefers-color-scheme: light)", color: "#FAF7F0" },
  ],
  width: "device-width",
  initialScale: 1,
};

// Inline script that runs before paint to avoid FOUC / hydration mismatch
const themeInitScript = `
(function() {
  try {
    var stored = localStorage.getItem('cb-theme');
    var theme = stored
      ? stored
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  } catch(e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Preconnect for Google Fonts */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Sora:wght@400;500;600;700;800&family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;1,400&display=swap"
          rel="stylesheet"
        />
        {/* Theme init — must run before paint */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <link rel="apple-touch-icon" href="/brand/app-icon.png" />
        <link rel="icon" type="image/png" href="/brand/app-icon.png" />
      </head>
      <body>{children}</body>
    </html>
  );
}
