"use client";

import { useEffect } from "react";
import { registerContestBellServiceWorker } from "@/lib/push";

/**
 * Registers /sw.js once in supporting browsers that expose both ServiceWorker and PushManager.
 */
export default function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window
    ) {
      void registerContestBellServiceWorker().catch(() => null);
    }
  }, []);

  return null;
}
