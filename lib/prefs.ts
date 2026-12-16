/**
 * User preferences persistence layer.
 * Backs local-only signed-out storage via localStorage and supplies helpers used
 * when merging into a user's Supabase account or resetting on sign-out.
 */

export type ReminderLeadOffset = "24h" | "1h" | "15m" | "at_start";

export const REMINDER_CHIP_OFFSETS: readonly ReminderLeadOffset[] = [
  "24h",
  "1h",
  "15m",
  "at_start",
];

export const REMINDER_OFFSET_LABELS: Record<ReminderLeadOffset, string> = {
  "24h": "24 hours before",
  "1h": "1 hour before",
  "15m": "15 minutes before",
  at_start: "When it starts",
};

export const REMINDER_OFFSET_SHORT: Record<ReminderLeadOffset, string> = {
  "24h": "24h before",
  "1h": "1h before",
  "15m": "15m before",
  at_start: "At start",
};

export const REMINDER_OFFSET_MS: Record<ReminderLeadOffset, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "1h": 60 * 60 * 1000,
  "15m": 15 * 60 * 1000,
  at_start: 0,
};

export const DEFAULT_REMINDER_OFFSETS: readonly ReminderLeadOffset[] = [
  "24h",
  "1h",
  "15m",
  "at_start",
];

export type PaletteId = "violet" | "forest" | "copper" | "arctic" | "graphite";
export type ThemeId = "dark" | "light";
export const DEFAULT_PALETTE: PaletteId = "copper";

export interface PrevContestStatusItem {
  contestId: string;
  platform: string;
  contestName?: string;
  practiced: boolean;
  savedForLater: boolean;
  updatedAtMs: number;
}

export function canNotifyContest(contest: { confidence: string }): boolean {
  return contest.confidence !== "estimated";
}

export function normalizeReminderOffsets(raw: unknown): ReminderLeadOffset[] {
  if (!Array.isArray(raw)) return [];
  const mapped: ReminderLeadOffset[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    let norm: ReminderLeadOffset | null = null;
    if (item === "24h" || item === "1d") norm = "24h";
    else if (item === "1h") norm = "1h";
    else if (item === "15m" || item === "30m" || item === "10m") norm = "15m";
    else if (item === "at_start" || item === "at-start") norm = "at_start";
    if (norm && !mapped.includes(norm)) mapped.push(norm);
  }
  return mapped;
}

/**
 * Multi-offset reminders enabled in Run 2 (24h, 1h, 15m, at-start).
 */
export const FEATURE_MULTI_REMINDERS = true;

export interface LocalDeliveryLogEntry {
  id: string;
  contestId: string;
  contestName: string;
  platform: string;
  offsetKey: ReminderLeadOffset;
  channel: "browser_notification" | "web_push" | "in_app";
  status: "sent" | "failed" | "skipped";
  deliveredAtMs: number;
  errorMessage?: string;
}

export interface UserPrefs {
  reminders: string[];
  favorites: string[];
  selectedPlatforms: string[];
  timezone: string;
}

export interface PrefsAdapter {
  getReminders(): string[];
  hasReminder(contestId: string): boolean;
  addReminder(contestId: string): string[];
  removeReminder(contestId: string): string[];
  toggleReminder(contestId: string): string[];
  getReminderOffsets(contestId: string): ReminderLeadOffset[];
  setReminderOffsets(contestId: string, offsets: ReminderLeadOffset[]): ReminderLeadOffset[];
  toggleReminderOffset(contestId: string, offset: ReminderLeadOffset): ReminderLeadOffset[];
  getDefaultReminderOffsets(): ReminderLeadOffset[];
  setDefaultReminderOffsets(offsets: ReminderLeadOffset[]): ReminderLeadOffset[];
  getFavorites(): string[];
  hasFavorite(contestId: string): boolean;
  toggleFavorite(contestId: string): string[];
  getMutedContests(): string[];
  toggleMutedContest(contestId: string): string[];
  getSelectedPlatforms(): string[];
  setSelectedPlatforms(platforms: string[]): void;
  getTimezone(): string | null;
  setTimezone(tz: string): void;
  getPalette(): PaletteId;
  setPalette(palette: PaletteId): void;
  getTheme(): ThemeId;
  setTheme(theme: ThemeId): void;
  getShowCountdownInTitle(): boolean;
  setShowCountdownInTitle(enabled: boolean): void;
  getSoundEnabled(): boolean;
  setSoundEnabled(enabled: boolean): void;
  getPushPromptDismissedAt(): number | null;
  setPushPromptDismissedAt(ms: number | null): void;
  getNotificationLog(): LocalDeliveryLogEntry[];
  appendNotificationLog(entry: Omit<LocalDeliveryLogEntry, "id">): LocalDeliveryLogEntry[];
  getPrevContestStatuses(): Record<string, PrevContestStatusItem>;
  setPrevContestStatus(
    contestId: string,
    patch: { platform: string; contestName?: string; practiced?: boolean; savedForLater?: boolean }
  ): Record<string, PrevContestStatusItem>;
  clearAccountSessionState(): void;
}

const KEYS = {
  reminders: "cb-reminders",
  reminderOffsets: "cb-reminder-offsets",
  defaultOffsets: "cb-default-reminder-offsets",
  favorites: "cb-favorites",
  muted: "cb-muted-contests",
  platforms: "cb-platform-filters",
  timezone: "cb-tz-2",
  palette: "cb-palette",
  theme: "cb-theme",
  showCountdownInTitle: "cb-show-countdown-title",
  sound: "cb-sound",
  pushPromptDismissedAt: "cb-push-prompt-dismissed-at",
  notifLog: "cb-notif-log",
  prevContestStatus: "cb-prev-contest-status",
} as const;

export const PREFS_CHANGE_EVENT = "cb-prefs-change";

function notifyPrefsChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PREFS_CHANGE_EVENT));
  }
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    notifyPrefsChange();
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const localPrefs: PrefsAdapter = {
  getReminders(): string[] {
    const list = readJson<unknown>(KEYS.reminders, []);
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const x of list) {
      if (typeof x === "string" && x && !seen.has(x)) {
        seen.add(x);
        out.push(x);
      }
    }
    return out;
  },

  hasReminder(contestId: string): boolean {
    return this.getReminders().includes(contestId);
  },

  addReminder(contestId: string): string[] {
    const current = this.getReminders();
    if (current.includes(contestId)) return current;
    const next = [...current, contestId];
    writeJson(KEYS.reminders, next);
    const existingOffsets = this.getReminderOffsets(contestId);
    if (existingOffsets.length === 0) {
      this.setReminderOffsets(contestId, this.getDefaultReminderOffsets());
    }
    return next;
  },

  removeReminder(contestId: string): string[] {
    const next = this.getReminders().filter((id) => id !== contestId);
    writeJson(KEYS.reminders, next);
    const map = readJson<Record<string, unknown>>(KEYS.reminderOffsets, {});
    if (contestId in map) {
      const rest = { ...map };
      delete rest[contestId];
      writeJson(KEYS.reminderOffsets, rest);
    }
    return next;
  },

  toggleReminder(contestId: string): string[] {
    return this.hasReminder(contestId)
      ? this.removeReminder(contestId)
      : this.addReminder(contestId);
  },

  getReminderOffsets(contestId: string): ReminderLeadOffset[] {
    const map = readJson<Record<string, unknown>>(KEYS.reminderOffsets, {});
    const normalized = normalizeReminderOffsets(map?.[contestId]);
    if (normalized.length > 0) return normalized;
    return this.hasReminder(contestId) ? this.getDefaultReminderOffsets() : [];
  },

  setReminderOffsets(contestId: string, offsets: ReminderLeadOffset[]): ReminderLeadOffset[] {
    const clean = normalizeReminderOffsets(offsets);
    const map = readJson<Record<string, ReminderLeadOffset[]>>(KEYS.reminderOffsets, {});
    writeJson(KEYS.reminderOffsets, { ...map, [contestId]: clean });
    if (clean.length > 0 && !this.hasReminder(contestId)) {
      const next = [...this.getReminders(), contestId];
      writeJson(KEYS.reminders, next);
    }
    return clean;
  },

  toggleReminderOffset(contestId: string, offset: ReminderLeadOffset): ReminderLeadOffset[] {
    const current = this.getReminderOffsets(contestId);
    const next = current.includes(offset)
      ? current.filter((x) => x !== offset)
      : [...current, offset];
    if (next.length === 0) {
      this.removeReminder(contestId);
      return [];
    }
    return this.setReminderOffsets(contestId, next);
  },

  getDefaultReminderOffsets(): ReminderLeadOffset[] {
    const stored = normalizeReminderOffsets(readJson<unknown>(KEYS.defaultOffsets, null));
    return stored.length > 0 ? stored : [...DEFAULT_REMINDER_OFFSETS];
  },

  setDefaultReminderOffsets(offsets: ReminderLeadOffset[]): ReminderLeadOffset[] {
    const clean = normalizeReminderOffsets(offsets);
    const finalList = clean.length > 0 ? clean : [...DEFAULT_REMINDER_OFFSETS];
    writeJson(KEYS.defaultOffsets, finalList);
    return finalList;
  },

  getMutedContests(): string[] {
    const list = readJson<unknown>(KEYS.muted, []);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  },

  getFavorites(): string[] {
    const list = readJson<unknown>(KEYS.favorites, []);
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const x of list) {
      if (typeof x === "string" && x && !seen.has(x)) {
        seen.add(x);
        out.push(x);
      }
    }
    return out;
  },

  hasFavorite(contestId: string): boolean {
    return this.getFavorites().includes(contestId);
  },

  toggleFavorite(contestId: string): string[] {
    const current = this.getFavorites();
    const next = current.includes(contestId)
      ? current.filter((id) => id !== contestId)
      : [...current, contestId];
    writeJson(KEYS.favorites, next);
    return next;
  },

  toggleMutedContest(contestId: string): string[] {
    const current = this.getMutedContests();
    const next = current.includes(contestId)
      ? current.filter((id) => id !== contestId)
      : [...current, contestId];
    writeJson(KEYS.muted, next);
    return next;
  },

  getSelectedPlatforms(): string[] {
    const list = readJson<unknown>(KEYS.platforms, []);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  },

  setSelectedPlatforms(platforms: string[]): void {
    const seen = new Set<string>();
    const clean = platforms.filter((p) => p && !seen.has(p) && seen.add(p));
    writeJson(KEYS.platforms, clean);
  },

  getTimezone(): string | null {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(KEYS.timezone);
    } catch {
      return null;
    }
  },

  setTimezone(tz: string): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(KEYS.timezone, tz);
      notifyPrefsChange();
    } catch {
      // Ignore storage errors
    }
  },

  getPalette(): PaletteId {
    if (typeof window === "undefined") return DEFAULT_PALETTE;
    try {
      const p = window.localStorage.getItem(KEYS.palette);
      if (
        p === "violet" ||
        p === "forest" ||
        p === "copper" ||
        p === "arctic" ||
        p === "graphite"
      )
        return p;
    } catch {}
    return DEFAULT_PALETTE;
  },

  setPalette(palette: PaletteId): void {
    if (typeof window === "undefined") return;
    document.documentElement.setAttribute("data-palette", palette);
    try {
      window.localStorage.setItem(KEYS.palette, palette);
      notifyPrefsChange();
    } catch {}
  },

  getTheme(): ThemeId {
    if (typeof window === "undefined") return "dark";
    try {
      const t = window.localStorage.getItem(KEYS.theme);
      if (t === "dark" || t === "light") return t;
    } catch {}
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  },

  setTheme(theme: ThemeId): void {
    if (typeof window === "undefined") return;
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem(KEYS.theme, theme);
      notifyPrefsChange();
    } catch {}
  },

  getShowCountdownInTitle(): boolean {
    if (typeof window === "undefined") return true;
    try {
      const raw = window.localStorage.getItem(KEYS.showCountdownInTitle);
      if (raw === "false" || raw === JSON.stringify(false)) return false;
      return true;
    } catch {
      return true;
    }
  },

  setShowCountdownInTitle(enabled: boolean): void {
    writeJson(KEYS.showCountdownInTitle, Boolean(enabled));
  },

  getSoundEnabled(): boolean {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(KEYS.sound) === "true";
    } catch {
      return false;
    }
  },

  setSoundEnabled(enabled: boolean): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(KEYS.sound, String(Boolean(enabled)));
      notifyPrefsChange();
    } catch {}
  },

  getPushPromptDismissedAt(): number | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(KEYS.pushPromptDismissedAt);
      if (!raw) return null;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch {
      return null;
    }
  },

  setPushPromptDismissedAt(ms: number | null): void {
    if (typeof window === "undefined") return;
    try {
      if (ms === null) {
        window.localStorage.removeItem(KEYS.pushPromptDismissedAt);
      } else {
        window.localStorage.setItem(KEYS.pushPromptDismissedAt, String(Math.floor(ms)));
      }
      notifyPrefsChange();
    } catch {}
  },

  getNotificationLog(): LocalDeliveryLogEntry[] {
    const list = readJson<unknown>(KEYS.notifLog, []);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (x): x is LocalDeliveryLogEntry =>
        Boolean(x) &&
        typeof x === "object" &&
        typeof (x as LocalDeliveryLogEntry).contestId === "string" &&
        typeof (x as LocalDeliveryLogEntry).offsetKey === "string"
    );
  },

  appendNotificationLog(entry: Omit<LocalDeliveryLogEntry, "id">): LocalDeliveryLogEntry[] {
    const current = this.getNotificationLog();
    // Deduplicate same contest + offset + channel
    const dup = current.some(
      (e) =>
        e.contestId === entry.contestId &&
        e.offsetKey === entry.offsetKey &&
        e.channel === entry.channel
    );
    if (dup) return current;
    const item: LocalDeliveryLogEntry = {
      ...entry,
      id: `local-${entry.contestId}-${entry.offsetKey}-${entry.channel}`,
    };
    const next = [item, ...current].slice(0, 50);
    writeJson(KEYS.notifLog, next);
    return next;
  },

  getPrevContestStatuses(): Record<string, PrevContestStatusItem> {
    const raw = readJson<unknown>(KEYS.prevContestStatus, {});
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return raw as Record<string, PrevContestStatusItem>;
  },

  setPrevContestStatus(
    contestId: string,
    patch: { platform: string; contestName?: string; practiced?: boolean; savedForLater?: boolean }
  ): Record<string, PrevContestStatusItem> {
    const current = this.getPrevContestStatuses();
    const prev = current[contestId];
    const nextItem: PrevContestStatusItem = {
      contestId,
      platform: patch.platform,
      contestName: patch.contestName ?? prev?.contestName,
      practiced: patch.practiced ?? prev?.practiced ?? false,
      savedForLater: patch.savedForLater ?? prev?.savedForLater ?? false,
      updatedAtMs: Date.now(),
    };
    const nextMap = { ...current, [contestId]: nextItem };
    writeJson(KEYS.prevContestStatus, nextMap);
    return nextMap;
  },

  clearAccountSessionState(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(KEYS.reminders);
      window.localStorage.removeItem(KEYS.reminderOffsets);
      window.localStorage.removeItem(KEYS.favorites);
      window.localStorage.removeItem(KEYS.platforms);
      window.localStorage.removeItem(KEYS.muted);
      window.localStorage.removeItem(KEYS.notifLog);
      window.localStorage.removeItem(KEYS.prevContestStatus);
      window.localStorage.removeItem("cb-inapp-alerts");
      window.localStorage.removeItem("cb-fired-reminders");
      window.localStorage.removeItem("cb-push-endpoint");
      notifyPrefsChange();
      window.dispatchEvent(new Event("cb-notif-inbox-change"));
    } catch {}
  },
};
