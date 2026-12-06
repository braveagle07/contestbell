import { test, expect, Page, BrowserContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import * as fs from "node:fs";
import * as path from "node:path";
import { ApiResponse, Contest } from "../app/types";
import { PLATFORMS } from "../lib/platforms";

const SCREENS_DIR = path.join(process.cwd(), "test-results", "screens");
fs.mkdirSync(SCREENS_DIR, { recursive: true });

const BASE_NOW = Date.UTC(2026, 11, 6, 12, 0, 0); // Sun Dec 6 2026 12:00 UTC (17:30 IST)
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function makeContest(
  overrides: Partial<Contest> & { id: string; platform: string; name: string }
): Contest {
  const startMs = overrides.startMs ?? BASE_NOW + 4 * HOUR;
  const durationSec = overrides.durationSec ?? 7200;
  const endMs = overrides.endMs ?? startMs + durationSec * 1000;
  const status =
    overrides.status ??
    (BASE_NOW >= endMs ? "ended" : BASE_NOW >= startMs ? "live" : "upcoming");
  return {
    id: overrides.id,
    platform: overrides.platform,
    name: overrides.name,
    url: overrides.url ?? "https://example.com/contest",
    startMs,
    endMs,
    startTime: new Date(startMs).toISOString(),
    endTime: new Date(endMs).toISOString(),
    durationSec,
    status,
    kind: overrides.kind ?? "rated",
    confidence: overrides.confidence ?? "confirmed",
    source: overrides.source ?? "official",
  };
}

function buildDefaultFixtures(): Contest[] {
  return [
    makeContest({
      id: "Codeforces:2295",
      platform: "Codeforces",
      name: "Codeforces Round 999 (Div. 2)",
      url: "https://codeforces.com/contest/2295",
      startMs: BASE_NOW - 10 * MIN,
      durationSec: 7200,
      kind: "rated",
      confidence: "confirmed",
      source: "official",
    }),
    makeContest({
      id: "AtCoder:abc488",
      platform: "AtCoder",
      name: "AtCoder Beginner Contest 488",
      url: "https://atcoder.jp/contests/abc488",
      startMs: BASE_NOW + 45 * MIN,
      durationSec: 45 * 60, // 45m
      kind: "rated",
      confidence: "confirmed",
      source: "aggregator",
    }),
    makeContest({
      id: "CodeChef:START268",
      platform: "CodeChef",
      name: "Starters 268",
      url: "https://www.codechef.com/START268",
      startMs: BASE_NOW + 8 * HOUR, // 20:00 UTC -> 01:30 IST next day!
      durationSec: 2 * 3600,
      kind: "rated",
      confidence: "confirmed",
      source: "aggregator",
    }),
    makeContest({
      id: "LeetCode:est-weekly-533",
      platform: "LeetCode",
      name: "Weekly Contest 533",
      url: "https://leetcode.com/contest/",
      startMs: BASE_NOW + 3 * DAY,
      durationSec: 90 * 60, // 1h 30m
      kind: "rated",
      confidence: "estimated",
      source: "estimated",
    }),
    makeContest({
      id: "Codeforces:2291",
      platform: "Codeforces",
      name: "ICPC 2026 Online Challenge 2",
      url: "https://codeforces.com/contest/2291",
      startMs: BASE_NOW + 2 * HOUR,
      durationSec: 14 * 24 * 3600, // 14d -> Long-running only
      kind: "long",
      confidence: "confirmed",
      source: "official",
    }),
    makeContest({
      id: "Codeforces:2282",
      platform: "Codeforces",
      name: "Kotlin Heroes: Episode 15",
      url: "https://codeforces.com/contest/2282",
      startMs: BASE_NOW + 20 * MIN,
      durationSec: 9000,
      kind: "unrated",
      confidence: "confirmed",
      source: "official",
    }),
  ];
}

interface Diagnostics {
  consoleErrors: string[];
  consoleWarnings: string[];
  pageErrors: string[];
  failedRequests: string[];
}

function attachDiagnostics(page: Page): Diagnostics {
  const diag: Diagnostics = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
  };

  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() === "error") diag.consoleErrors.push(text);
    if (msg.type() === "warning") diag.consoleWarnings.push(text);
  });
  page.on("pageerror", (err) => {
    diag.pageErrors.push(err.message);
  });
  page.on("requestfailed", (req) => {
    diag.failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText})`);
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("favicon")) {
      diag.failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  return diag;
}

async function assertCleanPage(page: Page, diag: Diagnostics): Promise<void> {
  expect(diag.consoleErrors, "No console errors").toEqual([]);
  expect(diag.consoleWarnings, "No console warnings").toEqual([]);
  expect(diag.pageErrors, "No page errors").toEqual([]);
  expect(diag.failedRequests, "No failed requests").toEqual([]);

  const bodyText = await page.locator("body").innerText();
  expect(bodyText.toLowerCase()).not.toContain("clist");
  expect(bodyText.toLowerCase()).not.toContain("hydration");
  expect(bodyText.toLowerCase()).not.toContain("did not match");

  // Wait briefly for visible images to finish decoding
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll("img"))
            .filter((img) => img.offsetWidth > 0 && img.offsetHeight > 0)
            .every((img) => img.complete)
        ),
      { timeout: 5000 }
    )
    .toBe(true);

  // All rendered images must load cleanly
  const imgCheck = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll("img"));
    return imgs.map((img) => ({
      src: img.getAttribute("src"),
      complete: img.complete,
      naturalWidth: img.naturalWidth,
      visible: img.offsetWidth > 0 && img.offsetHeight > 0,
    }));
  });
  for (const img of imgCheck) {
    if (img.visible) {
      expect(img.complete, `Image loaded: ${img.src}`).toBe(true);
      expect(img.naturalWidth, `Image non-zero width: ${img.src}`).toBeGreaterThan(0);
    }
  }

  // Platform logo mapping + sizing assertions
  const logoMetrics = await page.evaluate(() => {
    const tiles = Array.from(document.querySelectorAll<HTMLElement>(".platform-logo-tile"));
    const visibleHeaderMarks = Array.from(document.querySelectorAll<HTMLImageElement>("header .bell-logo img"))
      .filter((img) => getComputedStyle(img).display !== "none");
    const visibleFooterMarks = Array.from(document.querySelectorAll<HTMLImageElement>("footer img"))
      .filter((img) => getComputedStyle(img).display !== "none");

    return {
      tiles: tiles
        .filter((el) => el.offsetWidth > 0 && el.offsetHeight > 0)
        .map((el) => {
          const img = el.querySelector<HTMLImageElement>("img");
          return {
            platform: el.dataset.platform ?? "",
            inHero: Boolean(el.closest(".hero-card")),
            width: el.offsetWidth,
            height: el.offsetHeight,
            src: img?.getAttribute("src") ?? null,
            complete: img?.complete ?? false,
            naturalWidth: img?.naturalWidth ?? 0,
          };
        }),
      headerMarkHeights: visibleHeaderMarks.map((img) => img.offsetHeight),
      footerMarkHeights: visibleFooterMarks.map((img) => img.offsetHeight),
    };
  });

  expect(logoMetrics.headerMarkHeights.length).toBe(1);
  expect(logoMetrics.headerMarkHeights[0]).toBeGreaterThanOrEqual(36);
  expect(logoMetrics.headerMarkHeights[0]).toBeLessThanOrEqual(40);
  expect(logoMetrics.footerMarkHeights.length).toBe(1);
  expect(logoMetrics.footerMarkHeights[0]).toBeGreaterThanOrEqual(26);
  expect(logoMetrics.footerMarkHeights[0]).toBeLessThanOrEqual(30);

  for (const tile of logoMetrics.tiles) {
    const expectedSrc = PLATFORMS[tile.platform]?.logo;
    expect(expectedSrc, `Platform ${tile.platform} has mapped logo`).toBeTruthy();
    expect(tile.src, `Tile ${tile.platform} matches registry src`).toBe(expectedSrc);
    expect(tile.complete).toBe(true);
    expect(tile.naturalWidth).toBeGreaterThan(0);
    if (tile.inHero) {
      expect(tile.width).toBe(36);
      expect(tile.height).toBe(36);
    } else {
      expect(tile.width).toBe(28);
      expect(tile.height).toBe(28);
    }
  }
  // No horizontal overflow
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow, "No horizontal overflow").toBeLessThanOrEqual(0);
}

async function mockApi(
  page: Page | BrowserContext,
  handler: () => ApiResponse
): Promise<void> {
  await page.route("**/api/contests", async (route) => {
    const body = handler();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        Date: new Date(body.serverTime).toUTCString(),
      },
      body: JSON.stringify(body),
    });
  });
}

test.describe("ContestBell production E2E", () => {
  const viewports = [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ];

  for (const theme of ["dark", "light"] as const) {
    for (const vp of viewports) {
      test(`renders cleanly at ${vp.width}x${vp.height} (${theme}) with axe-core & screenshots`, async ({
        browser,
      }) => {
        const context = await browser.newContext({
          viewport: vp,
          timezoneId: "Asia/Kolkata",
        });
        const page = await context.newPage();
        await page.clock.install({ time: BASE_NOW });

        await page.addInitScript((t) => {
          window.localStorage.setItem("cb-theme", t);
          window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
        }, theme);

        await mockApi(page, () => ({
          contests: buildDefaultFixtures(),
          serverTime: BASE_NOW,
          cachedAt: new Date(BASE_NOW).toISOString(),
          status: { primary: "ok", supplemental: "ok" },
        }));

        const diag = attachDiagnostics(page);
        await page.goto("/", { waitUntil: "domcontentloaded" });
        await expect(page.locator(".hero-card")).toBeVisible();
        // Wait briefly for reveal animations & images
        await page.clock.runFor(600);

        await assertCleanPage(page, diag);

        // Axe accessibility check (fail on serious or critical)
        const axe = await new AxeBuilder({ page }).analyze();
        const seriousOrCritical = axe.violations.filter(
          (v) => v.impact === "serious" || v.impact === "critical"
        );
        expect(
          seriousOrCritical,
          `Axe serious/critical violations: ${JSON.stringify(seriousOrCritical, null, 2)}`
        ).toEqual([]);

        // Scroll sections into view so IntersectionObserver reveals rows before fullPage screenshot
        await page.evaluate(async () => {
          const step = Math.max(300, window.innerHeight * 0.7);
          for (let y = 0; y <= document.body.scrollHeight; y += step) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 40));
          }
          window.scrollTo(0, 0);
        });
        await page.clock.runFor(600);
        await page.screenshot({
          path: path.join(SCREENS_DIR, `${theme}-${vp.width}x${vp.height}.png`),
          fullPage: true,
        });

        await context.close();
      });
    }
  }

  test("hero tiers, long-running isolation, EST. badges, and duration formats", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await context.newPage();
    await page.clock.install({ time: BASE_NOW });
    await page.addInitScript(() => {
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
    });

    // 1) Tier 0: live + rated wins over <60m and Kotlin Heroes
    let fixtures = buildDefaultFixtures();
    await mockApi(page, () => ({
      contests: fixtures,
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));

    const diag = attachDiagnostics(page);
    await page.goto("/");
    const hero = page.locator(".hero-card");
    await expect(hero).toContainText("Codeforces Round 999 (Div. 2)");
    await expect(hero).toContainText("Live now");

    // Long-running contest appears ONLY under #section-long-running, with "14d" duration
    const longSection = page.locator("#section-long-running");
    await expect(longSection).toContainText("ICPC 2026 Online Challenge 2");
    await expect(longSection).toContainText("14d");
    await expect(longSection).not.toContainText("336h");
    await expect(page.locator("#section-live")).not.toContainText("ICPC 2026 Online Challenge 2");
    await expect(page.locator("#section-today")).not.toContainText("ICPC 2026 Online Challenge 2");

    // Check duration strings 45m and 1h 30m
    await expect(page.locator("#section-today")).toContainText("45m");
    await expect(page.locator("#section-this-week")).toContainText("1h 30m");

    // EST. badge only on estimated contest (Weekly Contest 533)
    const estBadges = page.locator(".timetable-view .badge-estimated");
    await expect(estBadges).toHaveCount(1);
    const estRow = page.locator(".timetable-view .contest-row", {
      hasText: "Weekly Contest 533",
    });
    await expect(estRow.locator(".badge-estimated")).toHaveText("EST.");

    // 2) Tier 1 (<60 min) when no Tier 0 live+rated
    fixtures = buildDefaultFixtures().filter((c) => c.id !== "Codeforces:2295");
    await page.reload();
    await expect(hero).toContainText("AtCoder Beginner Contest 488");
    await expect(hero).toContainText("Starts in 45 min");

    // 3) Tier 2 (reminded) when no Tier 0 or Tier 1
    await page.evaluate(() => {
      window.localStorage.setItem("cb-reminders", JSON.stringify(["CodeChef:START268"]));
    });
    fixtures = buildDefaultFixtures().filter(
      (c) => c.id !== "Codeforces:2295" && c.id !== "AtCoder:abc488"
    );
    await page.reload();
    await expect(hero).toContainText("Starters 268");
    await expect(hero).toContainText("You set a reminder");

    // 4) Tier 3 (rated <24h) when no reminder
    await page.evaluate(() => {
      window.localStorage.removeItem("cb-reminders");
    });
    await page.reload();
    await expect(hero).toContainText("Starters 268");
    await expect(hero).toContainText("Rated · Starters");

    // 5) Tier 4 (selected platform) when no <24h
    await page.evaluate(() => {
      window.localStorage.setItem("cb-platform-filters", JSON.stringify(["LeetCode"]));
    });
    fixtures = buildDefaultFixtures().filter((c) => c.id === "LeetCode:est-weekly-533" || c.id === "Codeforces:2282");
    await page.reload();
    await expect(hero).toContainText("Weekly Contest 533");

    await assertCleanPage(page, diag);
    await context.close();
  });

  test("countdown ticks every second, syncs across cards, flips to Live at 0, handles skewed clock & hidden tab", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await context.newPage();

    // Skew device clock +5 minutes ahead of serverTime!
    const SKEWED_DEVICE_NOW = BASE_NOW + 5 * MIN;
    await page.clock.install({ time: SKEWED_DEVICE_NOW });
    await page.addInitScript(() => {
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
    });

    const soonContest = makeContest({
      id: "Codeforces:3000",
      platform: "Codeforces",
      name: "Codeforces Sprint Round",
      url: "https://codeforces.com/contest/3000",
      startMs: BASE_NOW + 5 * 1000, // 5 seconds after serverTime!
      durationSec: 3600,
      kind: "rated",
    });

    await mockApi(page, () => ({
      contests: [soonContest],
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));

    const diag = attachDiagnostics(page);
    await page.goto("/");

    const heroTimer = page.locator(".hero-card [aria-label^='Countdown:']");
    const rowTimer = page.locator("#section-today .contest-row [aria-label^='Countdown:']");

    // Despite +5m skewed device clock, serverTime offset calibrates timer to ~00:05
    await expect(heroTimer).toHaveAttribute("aria-label", /Countdown: 00:0[45]/);
    const t0Hero = await heroTimer.getAttribute("aria-label");
    const t0Row = await rowTimer.getAttribute("aria-label");
    expect(t0Hero).toBe(t0Row);

    // Pause while tab is hidden
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.clock.runFor(2000);
    // Should remain unchanged while hidden
    expect(await heroTimer.getAttribute("aria-label")).toBe(t0Hero);

    // Resync on visibilitychange
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(heroTimer).not.toHaveAttribute("aria-label", t0Hero!);

    // Tick remaining seconds until 0 -> flips to Live and regroups into #section-live without reload
    await page.clock.runFor(4000);
    await expect(page.locator("#section-live")).toContainText("Codeforces Sprint Round");
    await expect(page.locator("#section-today")).not.toContainText("Codeforces Sprint Round");
    await expect(page.locator(".hero-card")).toContainText("Live now");

    await assertCleanPage(page, diag);
    await context.close();
  });

  test("refreshes /api/contests after 60s and on window focus", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await context.newPage();
    await page.clock.install({ time: BASE_NOW });

    let callCount = 0;
    await mockApi(page, () => {
      callCount++;
      const name =
        callCount === 1
          ? "Codeforces Initial Round"
          : callCount === 2
          ? "Codeforces 60s Polled Round"
          : "Codeforces Focus Refreshed Round";
      return {
        contests: [
          makeContest({
            id: "Codeforces:4001",
            platform: "Codeforces",
            name,
            url: "https://codeforces.com/contest/4001",
            startMs: BASE_NOW + 3 * HOUR,
          }),
        ],
        serverTime: BASE_NOW,
        cachedAt: new Date(BASE_NOW).toISOString(),
        status: { primary: "ok", supplemental: "ok" },
      };
    });

    const diag = attachDiagnostics(page);
    await page.goto("/");
    await expect(page.locator(".hero-card")).toContainText("Codeforces Initial Round");

    // 60s interval poll
    await page.clock.runFor(61_000);
    await expect(page.locator(".hero-card")).toContainText("Codeforces 60s Polled Round");

    // Advance past dedupingInterval and trigger focus
    await page.clock.runFor(3_000);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.locator(".hero-card")).toContainText("Codeforces Focus Refreshed Round");

    await assertCleanPage(page, diag);
    await context.close();
  });

  test("timezone labels and Today/Tomorrow grouping across Asia/Kolkata, UTC, America/Los_Angeles", async ({
    browser,
  }) => {
    // Contest at 2026-12-06 20:00 UTC:
    // - Asia/Kolkata (UTC+5:30): 2026-12-07 01:30 IST -> Tomorrow
    // - UTC: 2026-12-06 20:00 UTC -> Today
    // - America/Los_Angeles (UTC-8): 2026-12-06 12:00 PST -> Today
    const boundaryContest = makeContest({
      id: "CodeChef:START268",
      platform: "CodeChef",
      name: "Starters 268",
      url: "https://www.codechef.com/START268",
      startMs: BASE_NOW + 8 * HOUR, // 20:00 UTC
    });

    const cases = [
      { tz: "Asia/Kolkata", abbr: "IST", expectedSection: "#section-tomorrow" },
      { tz: "UTC", abbr: "UTC", expectedSection: "#section-today" },
      { tz: "America/Los_Angeles", abbr: "PST", expectedSection: "#section-today" },
    ];

    for (const c of cases) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        timezoneId: c.tz,
      });
      const page = await context.newPage();
      await page.clock.install({ time: BASE_NOW });
      await mockApi(page, () => ({
        contests: [boundaryContest],
        serverTime: BASE_NOW,
        cachedAt: new Date(BASE_NOW).toISOString(),
        status: { primary: "ok", supplemental: "ok" },
      }));

      const diag = attachDiagnostics(page);
      await page.goto("/");
      await expect(page.locator("footer")).toContainText(`All times shown in ${c.abbr}`);
      await expect(page.locator(c.expectedSection)).toContainText("Starters 268");
      await assertCleanPage(page, diag);
      await context.close();
    }
  });

  test("chips & marquee show only platforms with upcoming contests, and all 8 platform logos load cleanly", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await context.newPage();
    await page.clock.install({ time: BASE_NOW });

    // 1) Default fixtures only have Codeforces, AtCoder, CodeChef, LeetCode
    let fixtures = buildDefaultFixtures();
    await mockApi(page, () => ({
      contests: fixtures,
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));

    const diag = attachDiagnostics(page);
    await page.goto("/");

    const filterGroup = page.getByRole("group", { name: "Filter contests by platform" });
    await expect(filterGroup).toContainText("Codeforces");
    await expect(filterGroup).toContainText("CodeChef");
    await expect(filterGroup).toContainText("LeetCode");
    await expect(filterGroup).toContainText("AtCoder");
    await expect(filterGroup).not.toContainText("HackerRank");
    await expect(filterGroup).not.toContainText("TopCoder");

    const marquee = page.getByRole("region", { name: "Supported platforms" });
    await expect(marquee).toContainText("Codeforces");
    await expect(marquee).not.toContainText("HackerEarth");

    // 2) With all 8 platforms active, all 8 render real <img> logos (no monograms)
    fixtures = [
      ...buildDefaultFixtures(),
      makeContest({ id: "HackerRank:hr1", platform: "HackerRank", name: "HR Sprint", startMs: BASE_NOW + 5 * HOUR }),
      makeContest({ id: "HackerEarth:he1", platform: "HackerEarth", name: "HE Circuits", startMs: BASE_NOW + 6 * HOUR }),
      makeContest({ id: "TopCoder:tc1", platform: "TopCoder", name: "SRM 900", startMs: BASE_NOW + 7 * HOUR }),
      makeContest({ id: "GeeksforGeeks:gfg1", platform: "GeeksforGeeks", name: "GFG Weekly", startMs: BASE_NOW + 9 * HOUR }),
    ];
    await page.reload();
    await expect(filterGroup).toContainText("HackerRank");
    await expect(filterGroup).toContainText("HackerEarth");
    await expect(filterGroup).toContainText("TopCoder");
    await expect(filterGroup).toContainText("GeeksforGeeks");
    await expect(page.locator(".monogram")).toHaveCount(0);

    await assertCleanPage(page, diag);
    await context.close();
  });
});
