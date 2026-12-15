/**
 * Resolves the canonical ContestBell site URL and display host without hardcoding a domain.
 * Priority: NEXT_PUBLIC_SITE_URL -> VERCEL_PROJECT_PRODUCTION_URL -> localhost (server metadata fallback).
 */

export function normalizeSiteOrigin(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  const hasScheme = /^https?:\/\//i.test(trimmed);
  const candidate = hasScheme
    ? trimmed
    : /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getSiteUrl(): string {
  return (
    normalizeSiteOrigin(process.env.NEXT_PUBLIC_SITE_URL) ??
    normalizeSiteOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
    normalizeSiteOrigin(process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL) ??
    "http://localhost:3000"
  );
}

export function getSiteDisplayHost(): string {
  const configuredOrigin =
    normalizeSiteOrigin(process.env.NEXT_PUBLIC_SITE_URL) ??
    normalizeSiteOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
    normalizeSiteOrigin(process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL);

  if (configuredOrigin) {
    try {
      return new URL(configuredOrigin).host;
    } catch {
      // fall through
    }
  }

  if (typeof window !== "undefined") {
    const host = window.location.host;
    if (host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
      return host;
    }
  }

  return "ContestBell";
}
