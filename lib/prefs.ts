/**
 * User preferences persistence layer.
 * Currently backed by localStorage; structured behind a PrefsAdapter interface
 * so reminders/filters/timezone can later migrate to user accounts or a backend.
 */

export interface UserPrefs {
  reminders: string[];
  selectedPlatforms: string[];
  timezone: string;
}

export interface PrefsAdapter {
  getReminders(): string[];
  hasReminder(contestId: string): boolean;
  addReminder(contestId: string): string[];
  removeReminder(contestId: string): string[];
  toggleReminder(contestId: string): string[];
  getSelectedPlatforms(): string[];
  setSelectedPlatforms(platforms: string[]): void;
  getTimezone(): string | null;
  setTimezone(tz: string): void;
}

const KEYS = {
  reminders: "cb-reminders",
  platforms: "cb-platform-filters",
  timezone: "cb-tz-2",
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
};
