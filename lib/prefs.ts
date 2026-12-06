/**
 * User preferences persistence layer.
 * Currently backed by localStorage; structured behind a PrefsAdapter interface
 * so reminders/filters/timezone can later migrate to user accounts or a backend.
 */

export type ReminderLeadOffset = "1d" | "1h" | "30m" | "10m";
export const REMINDER_CHIP_OFFSETS: readonly ReminderLeadOffset[] = ["1d", "1h", "30m", "10m"];
export type PaletteId = "violet" | "forest";
export type ThemeId = "dark" | "light";
export const DEFAULT_PALETTE: PaletteId = "violet";

export function canNotifyContest(contest: { confidence: string }): boolean {
  return contest.confidence !== "estimated";
}

/**
 * Keep multi-offset notification chips behind an explicit feature flag until
 * background push/service-worker notifications ship, so UI never over-promises.
 */
export const FEATURE_MULTI_REMINDERS = false;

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
  toggleReminderOffset(contestId: string, offset: ReminderLeadOffset): ReminderLeadOffset[];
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
}

const KEYS = {
  reminders: "cb-reminders",
  reminderOffsets: "cb-reminder-offsets",
  favorites: "cb-favorites",
  muted: "cb-muted-contests",
  platforms: "cb-platform-filters",
  timezone: "cb-tz-2",
  palette: "cb-palette",
  theme: "cb-theme",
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
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  },

  hasReminder(contestId: string): boolean {
    return this.getReminders().includes(contestId);
  },

  addReminder(contestId: string): string[] {
    const current = this.getReminders();
    if (current.includes(contestId)) return current;
    const next = [...current, contestId];
    writeJson(KEYS.reminders, next);
    return next;
  },

  removeReminder(contestId: string): string[] {
    const next = this.getReminders().filter((id) => id !== contestId);
    writeJson(KEYS.reminders, next);
    return next;
  },

  toggleReminder(contestId: string): string[] {
    return this.hasReminder(contestId)
      ? this.removeReminder(contestId)
      : this.addReminder(contestId);
  },

  getReminderOffsets(contestId: string): ReminderLeadOffset[] {
    const map = readJson<Record<string, unknown>>(KEYS.reminderOffsets, {});
    const arr = map?.[contestId];
    if (!Array.isArray(arr)) return [];
    return arr.filter((x): x is ReminderLeadOffset =>
      REMINDER_CHIP_OFFSETS.includes(x as ReminderLeadOffset)
    );
  },

  toggleReminderOffset(contestId: string, offset: ReminderLeadOffset): ReminderLeadOffset[] {
    const map = readJson<Record<string, ReminderLeadOffset[]>>(KEYS.reminderOffsets, {});
    const current = this.getReminderOffsets(contestId);
    const next = current.includes(offset)
      ? current.filter((x) => x !== offset)
      : [...current, offset];
    writeJson(KEYS.reminderOffsets, { ...map, [contestId]: next });
    return next;
  },

  getMutedContests(): string[] {
    const list = readJson<unknown>(KEYS.muted, []);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  },

  getFavorites(): string[] {
    const list = readJson<unknown>(KEYS.favorites, []);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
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
    writeJson(KEYS.platforms, platforms);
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
      if (p === "violet" || p === "forest") return p;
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
};
