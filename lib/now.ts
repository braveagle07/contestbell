"use client";

import { useSyncExternalStore } from "react";

let serverOffsetMs = 0;
let snapshotNowMs: number | null = null;
let timerId: ReturnType<typeof setTimeout> | null = null;
let visibilityBound = false;
const listeners = new Set<() => void>();

export function getCorrectedNow(): number {
  return Date.now() + serverOffsetMs;
}

export function getServerOffsetMs(): number {
  return serverOffsetMs;
}

export function setServerOffsetMs(offsetMs: number): void {
  if (!Number.isFinite(offsetMs)) return;
  serverOffsetMs = Math.round(offsetMs);
  if (typeof window !== "undefined") {
    snapshotNowMs = getCorrectedNow();
    emit();
    if (listeners.size > 0 && !document.hidden) {
      scheduleNextTick();
    }
  }
}

/**
 * Calibrate local clock against server time with half-RTT compensation.
 * Prefers explicit `serverTime` from JSON, falling back to HTTP `Date` header.
 */
export function calibrateServerClock(options: {
  serverTimeMs?: number | null;
  dateHeader?: string | null;
  requestStartLocalMs: number;
  responseEndLocalMs: number;
}): void {
  let refServerMs: number | null = null;
  if (typeof options.serverTimeMs === "number" && Number.isFinite(options.serverTimeMs)) {
    refServerMs = options.serverTimeMs;
  } else if (options.dateHeader) {
    const parsed = Date.parse(options.dateHeader);
    if (Number.isFinite(parsed)) refServerMs = parsed;
  }
  if (refServerMs === null) return;

  const rtt = Math.max(0, options.responseEndLocalMs - options.requestStartLocalMs);
  const estimatedServerNow = refServerMs + rtt / 2;
  const nextOffset = Math.round(estimatedServerNow - options.responseEndLocalMs);

  // Ignore negligible sub-250ms jitter so steady ticks stay smooth
  if (Math.abs(nextOffset - serverOffsetMs) >= 250) {
    setServerOffsetMs(nextOffset);
  }
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function clearTicker(): void {
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
}

function scheduleNextTick(): void {
  clearTicker();
  if (typeof document !== "undefined" && document.hidden) return;
  if (listeners.size === 0) return;

  const now = getCorrectedNow();
  const msIntoSec = ((now % 1000) + 1000) % 1000;
  // Align strictly to the next second boundary with drift correction
  const delay = Math.max(16, 1000 - msIntoSec);

  timerId = setTimeout(() => {
    snapshotNowMs = getCorrectedNow();
    emit();
    scheduleNextTick();
  }, delay);
}

function handleVisibilityChange(): void {
  if (typeof document === "undefined") return;
  if (document.hidden) {
    clearTicker();
  } else {
    resyncNow();
  }
}

function handleWindowResume(): void {
  if (typeof document !== "undefined" && document.hidden) return;
  resyncNow();
}

/**
 * Re-computes time from Date.now() + serverOffsetMs immediately and aligns the
 * next tick to the second boundary. Call on visibilitychange/pageshow/focus/online.
 */
export function resyncNow(): number {
  const next = getCorrectedNow();
  if (typeof window !== "undefined") {
    snapshotNowMs = next;
    emit();
    if (listeners.size > 0 && (typeof document === "undefined" || !document.hidden)) {
      scheduleNextTick();
    }
  }
  return next;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  if (typeof window !== "undefined") {
    snapshotNowMs = getCorrectedNow();
    if (!visibilityBound) {
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", handleVisibilityChange);
      }
      window.addEventListener("pageshow", handleWindowResume);
      window.addEventListener("focus", handleWindowResume);
      window.addEventListener("online", handleWindowResume);
      visibilityBound = true;
    }
    if (timerId === null && (typeof document === "undefined" || !document.hidden)) {
      scheduleNextTick();
    }
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearTicker();
      if (visibilityBound && typeof window !== "undefined") {
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", handleVisibilityChange);
        }
        window.removeEventListener("pageshow", handleWindowResume);
        window.removeEventListener("focus", handleWindowResume);
        window.removeEventListener("online", handleWindowResume);
        visibilityBound = false;
      }
    }
  };
}

function getSnapshot(): number | null {
  if (typeof window === "undefined") return null;
  if (snapshotNowMs === null) {
    snapshotNowMs = getCorrectedNow();
  }
  return snapshotNowMs;
}

function getServerSnapshot(): number | null {
  return null;
}

/**
 * Shared app-wide live clock hook.
 * Returns `null` during SSR/initial hydration to avoid hydration mismatches,
 * then returns drift-corrected server-calibrated epoch ms aligned to each second.
 */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
