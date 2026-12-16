import { localPrefs } from "@/lib/prefs";

let sharedCtx: AudioContext | null = null;
let listenersInstalled = false;
let audioUnlocked = false;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function getOrCreateContext(): AudioContext | null {
  if (sharedCtx) return sharedCtx;
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

/**
 * Unlocks Web Audio on an active user gesture; fails silently if unsupported or blocked.
 */
export async function unlockBellAudio(): Promise<boolean> {
  try {
    const ctx = getOrCreateContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    audioUnlocked = ctx.state === "running";
    return audioUnlocked;
  } catch {
    return false;
  }
}

/**
 * Registers one-time interaction listeners so audio unlocks silently on the user's
 * first click or key press anywhere in the app.
 */
export function installBellAudioUnlock(): void {
  if (typeof window === "undefined" || listenersInstalled) return;
  listenersInstalled = true;

  const onGesture = () => {
    void unlockBellAudio().then((ok) => {
      if (ok && typeof window !== "undefined") {
        window.removeEventListener("pointerdown", onGesture);
        window.removeEventListener("keydown", onGesture);
        window.removeEventListener("touchstart", onGesture);
      }
    });
  };

  window.addEventListener("pointerdown", onGesture, { passive: true });
  window.addEventListener("keydown", onGesture, { passive: true });
  window.addEventListener("touchstart", onGesture, { passive: true });
}

/**
 * Plays a short original two-partial bell chime via Web Audio.
 * Respects the user's mute/sound preference and fails silently if audio is blocked.
 */
export async function playBellChime(options?: { respectMute?: boolean }): Promise<boolean> {
  const respectMute = options?.respectMute ?? true;
  if (respectMute && !localPrefs.getSoundEnabled()) {
    return false;
  }

  try {
    const ctx = getOrCreateContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (ctx.state !== "running") return false;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.18, now + 0.012);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
    master.connect(ctx.destination);

    // Warm bell partials (A5 + E6 + soft A6 strike)
    const partials: { freq: number; gain: number; decay: number }[] = [
      { freq: 880, gain: 0.7, decay: 0.55 },
      { freq: 1318.51, gain: 0.35, decay: 0.42 },
      { freq: 1760, gain: 0.16, decay: 0.28 },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const partialGain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(p.freq, now);
      partialGain.gain.setValueAtTime(p.gain, now);
      partialGain.gain.exponentialRampToValueAtTime(0.001, now + p.decay);
      osc.connect(partialGain);
      partialGain.connect(master);
      osc.start(now);
      osc.stop(now + p.decay + 0.02);
    }

    return true;
  } catch {
    return false;
  }
}
