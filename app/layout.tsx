import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import "@fontsource/sora/400.css";
import "@fontsource/sora/500.css";
import "@fontsource/sora/600.css";
import "@fontsource/sora/700.css";
import "@fontsource/sora/800.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "./globals.css";
import MotionProvider from "@/components/MotionProvider";
import ServiceWorkerRegistrar from "@/components/ServiceWorkerRegistrar";
import TabTitleController from "@/components/TabTitleController";
import { AuthProvider } from "@/lib/supabase/auth-context";
import { getSiteUrl } from "@/lib/site-url";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: "ContestBell",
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
    title: "ContestBell",
    description:
      "Every major coding contest, one place. Live countdowns. Calendar reminders. Zero excuses.",
    type: "website",
    images: ["/logos/brand/icon-512.png"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#14100E" },
    { media: "(prefers-color-scheme: light)", color: "#FAF5EE" },
  ],
  width: "device-width",
  initialScale: 1,
};

// Inline script that runs before paint to avoid FOUC / hydration mismatch
const themeInitScript = `
(function() {
  try {
    var storedTheme = localStorage.getItem('cb-theme');
    var theme = storedTheme === 'light' || storedTheme === 'dark'
      ? storedTheme
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var storedPalette = localStorage.getItem('cb-palette');
    var palette = (storedPalette === 'forest' || storedPalette === 'violet' || storedPalette === 'copper' || storedPalette === 'arctic' || storedPalette === 'graphite')
      ? storedPalette
      : 'copper';
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-palette', palette);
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
        {/* Theme init — must run before paint */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <link rel="apple-touch-icon" href="/logos/brand/apple-touch-icon.png" />
        <link rel="icon" type="image/svg+xml" href="/logos/brand/favicon.svg" />
        <link rel="icon" type="image/png" sizes="192x192" href="/logos/brand/icon-192.png" />
      </head>
      <body>
        <MotionProvider>
          <AuthProvider>
            <ServiceWorkerRegistrar />
            <Suspense fallback={null}>
              <TabTitleController />
            </Suspense>
            {children}
          </AuthProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
