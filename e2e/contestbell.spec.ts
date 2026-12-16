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
  overrides: Partial<Contest> & { id: string; platform: string; name: string },
  anchorMs = BASE_NOW
): Contest {
  const startMs = overrides.startMs ?? anchorMs + 4 * HOUR;
  const durationSec = overrides.durationSec ?? 7200;
  const endMs = overrides.endMs ?? startMs + durationSec * 1000;
  const status =
    overrides.status ??
    (anchorMs >= endMs ? "ended" : anchorMs >= startMs ? "live" : "upcoming");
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

function buildDefaultFixtures(anchorMs = BASE_NOW): Contest[] {
  return [
    makeContest({
      id: "Codeforces:2295",
      platform: "Codeforces",
      name: "Codeforces Round 999 (Div. 2)",
      url: "https://codeforces.com/contest/2295",
      startMs: anchorMs - 10 * MIN,
      durationSec: 7200,
      kind: "rated",
      confidence: "confirmed",
      source: "official",
    }, anchorMs),
    makeContest({
      id: "AtCoder:abc488",
      platform: "AtCoder",
      name: "AtCoder Beginner Contest 488",
      url: "https://atcoder.jp/contests/abc488",
      startMs: anchorMs + 45 * MIN,
      durationSec: 45 * 60, // 45m
      kind: "rated",
      confidence: "confirmed",
      source: "aggregator",
    }, anchorMs),
    makeContest({
      id: "CodeChef:START268",
      platform: "CodeChef",
      name: "Starters 268",
      url: "https://www.codechef.com/START268",
      startMs: anchorMs + 8 * HOUR, // +8h from anchor
      durationSec: 2 * 3600,
      kind: "rated",
      confidence: "confirmed",
      source: "aggregator",
    }, anchorMs),
    makeContest({
      id: "LeetCode:est-weekly-533",
      platform: "LeetCode",
      name: "Weekly Contest 533",
      url: "https://leetcode.com/contest/",
      startMs: anchorMs + 3 * DAY,
      durationSec: 90 * 60, // 1h 30m
      kind: "rated",
      confidence: "estimated",
      source: "estimated",
    }, anchorMs),
    makeContest({
      id: "Codeforces:2291",
      platform: "Codeforces",
      name: "ICPC 2026 Online Challenge 2",
      url: "https://codeforces.com/contest/2291",
      startMs: anchorMs + 2 * HOUR,
      durationSec: 14 * 24 * 3600, // 14d -> Long-running only
      kind: "long",
      confidence: "confirmed",
      source: "official",
    }, anchorMs),
    makeContest({
      id: "Codeforces:2282",
      platform: "Codeforces",
      name: "Kotlin Heroes: Episode 15",
      url: "https://codeforces.com/contest/2282",
      startMs: anchorMs + 20 * MIN,
      durationSec: 9000,
      kind: "unrated",
      confidence: "confirmed",
      source: "official",
    }, anchorMs),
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
    const visibleHeaderMarks = Array.from(
      document.querySelectorAll<SVGSVGElement>("header .bell-logo svg.bell-physics-mark")
    ).filter(
      (svg) =>
        getComputedStyle(svg).display !== "none" &&
        svg.getClientRects().length > 0 &&
        svg.getBoundingClientRect().height > 0
    );
    const visibleFooterMarks = Array.from(document.querySelectorAll<HTMLImageElement>("footer img"))
      .filter(
        (img) =>
          getComputedStyle(img).display !== "none" &&
          img.getClientRects().length > 0 &&
          img.offsetHeight > 0
      );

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
      headerMarkHeights: visibleHeaderMarks.map((svg) => Math.round(svg.getBoundingClientRect().height)),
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

  await page.route("**/api/previous-contests*", async (route) => {
    const url = new URL(route.request().url());
    const platform = url.searchParams.get("platform") ?? "";
    const name = url.searchParams.get("name") ?? "";
    const anchor = BASE_NOW;

    if (platform === "CodeChef") {
      const n = Number(name.match(/Starters\s*#?(\d+)/i)?.[1] ?? 268);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          supported: true,
          seriesLabel: "Starters",
          items: [1, 2, 3].map((k) => ({
            id: `CodeChef:START${n - k}`,
            title: `Starters ${n - k}`,
            platform: "CodeChef",
            series: "Starters",
            startMs: anchor - k * 7 * DAY,
            endMs: anchor - k * 7 * DAY + 7200_000,
            contestUrl: `https://www.codechef.com/START${n - k}`,
            problemsUrl: null,
          })),
        }),
      });
      return;
    }

    if (platform === "Codeforces") {
      const div = name.match(/\bDiv\.?\s*[1-4]\b/i)?.[0] ?? "Div. 2";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          supported: true,
          seriesLabel: div,
          items: [1, 2, 3].map((k) => ({
            id: `Codeforces:${2290 - k}`,
            title: `Codeforces Round ${998 - k} (${div})`,
            platform: "Codeforces",
            series: div,
            isFallback: false,
            startMs: anchor - k * 7 * DAY,
            endMs: anchor - k * 7 * DAY + 7200_000,
            contestUrl: `https://codeforces.com/contest/${2290 - k}`,
            problemsUrl: `https://codeforces.com/contest/${2290 - k}/problems`,
          })),
        }),
      });
      return;
    }

    if (platform === "AtCoder") {
      const n = Number(name.match(/(\d+)/)?.[1] ?? 488);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          supported: true,
          seriesLabel: "ABC",
          items: [1, 2, 3].map((k) => ({
            id: `AtCoder:abc${n - k}`,
            title: `AtCoder Beginner Contest ${n - k}`,
            platform: "AtCoder",
            series: "ABC",
            startMs: anchor - k * 7 * DAY,
            endMs: anchor - k * 7 * DAY + 6000_000,
            contestUrl: `https://atcoder.jp/contests/abc${n - k}`,
            problemsUrl: `https://atcoder.jp/contests/abc${n - k}/tasks`,
          })),
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        supported: false,
        seriesLabel: null,
        items: [],
        message: `Previous contests not available for ${platform}.`,
      }),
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
    await page.goto("/", { waitUntil: "networkidle" });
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
    await page.reload({ waitUntil: "networkidle" });
    await expect(hero).toContainText("AtCoder Beginner Contest 488");
    await expect(hero).toContainText("Starts in 45 min");

    // 3) Pre-login local cb-reminders must NOT activate for signed-out users -> falls through to Tier 3 (rated <24h)
    await page.evaluate(() => {
      window.localStorage.setItem("cb-reminders", JSON.stringify(["CodeChef:START268"]));
    });
    fixtures = buildDefaultFixtures().filter(
      (c) => c.id !== "Codeforces:2295" && c.id !== "AtCoder:abc488"
    );
    await page.reload({ waitUntil: "networkidle" });
    await expect(hero).toContainText("Starters 268");
    await expect(hero).toContainText("Rated · Starters");

    // 4) Removing cb-reminders continues showing Tier 3 cleanly
    await page.evaluate(() => {
      window.localStorage.removeItem("cb-reminders");
    });
    await page.reload({ waitUntil: "networkidle" });
    await expect(hero).toContainText("Starters 268");
    await expect(hero).toContainText("Rated · Starters");

    // 5) Tier 4 (selected platform) when no <24h
    await page.evaluate(() => {
      window.localStorage.setItem("cb-platform-filters", JSON.stringify(["LeetCode"]));
    });
    fixtures = buildDefaultFixtures().filter((c) => c.id === "LeetCode:est-weekly-533" || c.id === "Codeforces:2282");
    await page.reload({ waitUntil: "networkidle" });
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
    await page.goto("/", { waitUntil: "networkidle" });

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
    await page.goto("/", { waitUntil: "networkidle" });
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
    await page.goto("/", { waitUntil: "networkidle" });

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

  test("row navigation -> /contests/[slug], nested buttons isolated, clashes & EST. notes", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "America/New_York",
    });
    const page = await context.newPage();
    await page.clock.install({ time: BASE_NOW });
    await page.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "dark");
      window.localStorage.setItem("cb-tz-2", "America/New_York");
    });

    const clashFixtures = [
      ...buildDefaultFixtures(),
      makeContest({
        id: "CodeChef:START_CLASH",
        platform: "CodeChef",
        name: "CodeChef Clash Cup",
        url: "https://www.codechef.com/START_CLASH",
        startMs: BASE_NOW + 60 * MIN,
        durationSec: 7200, // overlaps AtCoder abc488 (45m..90m)
        kind: "rated",
      }),
    ];

    await mockApi(page, () => ({
      contests: clashFixtures,
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));

    const diag = attachDiagnostics(page);
    await page.goto("/", { waitUntil: "networkidle" });

    // Hover Time Ribbon pill highlights corresponding row and captures dark view
    const ribbon = page.locator(".time-ribbon");
    await ribbon.evaluate((el) => el.scrollIntoView({ block: "start" }));
    const pill = page.locator(".ribbon-pill[data-contest-id='AtCoder:abc488']");
    await pill.hover();
    const row = page.locator(".timetable-view .contest-row[data-contest-id='AtCoder:abc488']");
    await expect(row).toHaveClass(/is-ribbon-linked/);
    await page.screenshot({ path: path.join(SCREENS_DIR, "ribbon-and-hover-dark.png") });

    // Nested action buttons inside row must NOT navigate to /contests/[slug]
    await row.getByRole("button", { name: /More actions/i }).click();
    await expect(page.getByRole("menuitem", { name: /Add to Calendar/i })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await page.keyboard.press("Escape");

    await row.getByRole("button", { name: /Remind me/i }).click();
    await expect(page).toHaveURL(/\/$/);
    const rowRemindDialog = page.getByRole("dialog", { name: /Sign in required/i });
    await expect(rowRemindDialog).toContainText("Sign in with Google to get reminders");
    await expect(rowRemindDialog.getByRole("button", { name: /Sign in with Google/i })).toBeVisible();
    await page.keyboard.press("Escape");

    // Click row cell text (not buttons) -> navigates cleanly to /contests/ac-abc488 via stretched link
    const timeBox = await row.locator(".row-time").boundingBox();
    expect(timeBox).toBeTruthy();
    await page.mouse.click(timeBox!.x + 12, timeBox!.y + 12);
    await expect(page).toHaveURL(/\/contests\/ac-abc488$/);
    await page.clock.runFor(500);
    await expect(page).toHaveTitle("AtCoder Beginner Contest 488 · ContestBell");
    await expect(page.locator("h1:visible")).toContainText("AtCoder Beginner Contest 488");
    await expect(page.getByLabel("Schedule details")).toContainText("Your timezone");
    await expect(page.getByLabel("Schedule details")).toContainText("IST (Asia/Kolkata)");
    await expect(page.getByLabel("Overlapping and clashing contests")).toContainText("CodeChef Clash Cup");
    await page.screenshot({ path: path.join(SCREENS_DIR, "contest-page-dark.png"), fullPage: true });

    // Toggle theme on contest page & wait for compositor circular ViewTransition before light screenshot
    await page.locator(".theme-toggle >> visible=true").first().click();
    await page.clock.runFor(450);
    await new Promise((r) => setTimeout(r, 550));
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.screenshot({ path: path.join(SCREENS_DIR, "contest-page-light.png"), fullPage: true });

    // Back link returns cleanly
    await page.getByRole("link", { name: "Back to contests", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.clock.runFor(450);

    // Estimated contest page shows estimated note
    const estRow = page.locator(".timetable-view .contest-row[data-contest-id='LeetCode:est-weekly-533']");
    await estRow.locator(".row-contest-name").click();
    await expect(page).toHaveURL(/\/contests\/lc-est-weekly-533$/);
    await page.clock.runFor(450);
    await expect(page.getByRole("note")).toContainText("Estimated schedule");

    // Unknown / ended slug shows friendly fallback with Back link and zero console/network errors
    await page.goto("/contests/unknown-slug-999");
    await expect(page.locator("h1:visible")).toContainText("Contest ended or not found");
    await expect(page.getByRole("link", { name: /Browse active contests/i })).toBeVisible();

    await assertCleanPage(page, diag);
    await context.close();
  });

  test("focus mode passes axe contrast in light & dark, Esc exits, transitions to LIVE at zero", async ({
    browser,
  }) => {
    for (const theme of ["dark", "light"] as const) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        timezoneId: "Asia/Kolkata",
      });
      const page = await context.newPage();
      await page.clock.install({ time: BASE_NOW });
      await page.addInitScript((t) => {
        window.localStorage.setItem("cb-theme", t);
        window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
      }, theme);

      const sprintContest = makeContest({
        id: "Codeforces:3100",
        platform: "Codeforces",
        name: "Focus Sprint Round",
        url: "https://codeforces.com/contest/3100",
        startMs: BASE_NOW + 6000, // 6 seconds until live
        durationSec: 3600,
        kind: "rated",
      });

      await mockApi(page, () => ({
        contests: [sprintContest],
        serverTime: BASE_NOW,
        cachedAt: new Date(BASE_NOW).toISOString(),
        status: { primary: "ok", supplemental: "ok" },
      }));

      const diag = attachDiagnostics(page);
      await page.goto("/");

      // Open Focus Mode from hero button
      await page.locator(".hero-card").getByRole("button", { name: /Focus Mode/i }).click();
      const dialog = page.getByRole("dialog", { name: /Focus mode:/i });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("Focus Sprint Round");
      await page.screenshot({ path: path.join(SCREENS_DIR, `focus-${theme}.png`) });

      // Axe WCAG AA check specifically with Focus Mode open
      const axe = await new AxeBuilder({ page }).analyze();
      expect(
        axe.violations,
        `Axe violations in focus mode (${theme}): ${JSON.stringify(axe.violations, null, 2)}`
      ).toEqual([]);

      if (theme === "dark") {
        // Advance clock past T-0 to verify LIVE flip, elapsed timer, progress bar & Go button
        await page.clock.runFor(7000);
        await expect(dialog).toContainText("LIVE · ELAPSED");
        await expect(dialog.getByRole("link", { name: /Go to Focus Sprint Round/i })).toBeVisible();
        await page.screenshot({ path: path.join(SCREENS_DIR, "focus-live-dark.png") });
      }

      // Escape exits Focus Mode cleanly
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);

      await assertCleanPage(page, diag);
      await context.close();
    }
  });

  test("reduced motion disables animations cleanly; scrub meets CLS < 0.1 & no >200ms long tasks", async ({
    browser,
  }) => {
    // 1) Reduced motion parity check
    const rmCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
      reducedMotion: "reduce",
    });
    const rmPage = await rmCtx.newPage();
    await rmPage.clock.install({ time: BASE_NOW });
    await mockApi(rmPage, () => ({
      contests: buildDefaultFixtures(),
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));
    const rmDiag = attachDiagnostics(rmPage);
    await rmPage.goto("/");
    await rmPage.clock.runFor(300);

    const activeAnimCount = await rmPage.evaluate(() =>
      document.getAnimations().filter((a) => a.playState === "running").length
    );
    expect(activeAnimCount, "No running animations under prefers-reduced-motion: reduce").toBe(0);
    await assertCleanPage(rmPage, rmDiag);
    await rmCtx.close();

    // 2) CLS + Long Task + FPS telemetry on scrub
    const perfCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const perfPage = await perfCtx.newPage();
    await perfPage.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "dark");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
      (window as unknown as { __cbCls: number; __cbLongTasks: number[] }).__cbCls = 0;
      (window as unknown as { __cbLongTasks: number[] }).__cbLongTasks = [];
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>) {
            if (!entry.hadRecentInput && typeof entry.value === "number") {
              (window as unknown as { __cbCls: number }).__cbCls += entry.value;
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {}
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            (window as unknown as { __cbLongTasks: number[] }).__cbLongTasks.push(entry.duration);
          }
        }).observe({ type: "longtask", buffered: true });
      } catch {}
    });

    const perfNow = Date.now();
    await mockApi(perfPage, () => ({
      contests: buildDefaultFixtures(perfNow),
      serverTime: perfNow,
      cachedAt: new Date(perfNow).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));

    const diag = attachDiagnostics(perfPage);
    await perfPage.goto("/");

    const viewport = perfPage.locator(".ribbon-viewport");
    await expect(viewport).toBeVisible();
    const box = await viewport.boundingBox();
    expect(box).toBeTruthy();

    // Measure FPS while scrubbing Time Ribbon
    const fpsPromise = perfPage.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let frames = 0;
          const start = performance.now();
          function step(now: number) {
            frames++;
            if (now - start >= 500) {
              resolve(Math.round((frames * 1000) / (now - start)));
            } else {
              requestAnimationFrame(step);
            }
          }
          requestAnimationFrame(step);
        })
    );

    if (box) {
      const cy = box.y + box.height / 2;
      await perfPage.mouse.move(box.x + box.width * 0.7, cy);
      await perfPage.mouse.down();
      await perfPage.mouse.move(box.x + box.width * 0.25, cy, { steps: 15 });
      await perfPage.mouse.up();
    }

    const measuredFps = await fpsPromise;
    await perfPage.waitForTimeout(300);

    const perfMetrics = await perfPage.evaluate(() => ({
      cls: (window as unknown as { __cbCls: number }).__cbCls,
      longTasks: (window as unknown as { __cbLongTasks: number[] }).__cbLongTasks,
    }));

    console.log(
      `[perf-telemetry] ribbon scrub FPS=${measuredFps}, CLS=${perfMetrics.cls.toFixed(4)}, longTasks=${JSON.stringify(
        perfMetrics.longTasks.map((d) => Math.round(d))
      )}`
    );

    expect(perfMetrics.cls, "CLS must stay under 0.1").toBeLessThan(0.1);
    const severeTasks = perfMetrics.longTasks.filter((d) => d > 200);
    expect(severeTasks, "No long tasks > 200ms during scrub").toEqual([]);

    // Reset zoom to today, switch to light theme, hover pill + capture light ribbon+row view
    const todayBtn = perfPage.getByRole("button", { name: /Jump timeline to Today/i });
    if (await todayBtn.count()) {
      await todayBtn.click();
    }
    await perfPage.getByRole("button", { name: /Switch to light theme/i }).first().click();
    await perfPage.waitForTimeout(550);
    await expect(perfPage.locator("html")).toHaveAttribute("data-theme", "light");
    await perfPage.locator(".time-ribbon").evaluate((el) => el.scrollIntoView({ block: "start" }));
    await perfPage.locator(".ribbon-pill[data-contest-id='AtCoder:abc488']").hover();
    await perfPage.screenshot({ path: path.join(SCREENS_DIR, "ribbon-and-hover-light.png") });

    await assertCleanPage(perfPage, diag);
    await perfCtx.close();
  });

  test("1A fixes: no 60s rings, single-list marquee, sticky 7d Time Ribbon without >48h/bands, EST. no alerts, Link unavailable", async ({
    browser,
  }) => {
    // Desktop 1440x900
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await ctx.newPage();
    await page.clock.install({ time: BASE_NOW });
    await page.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "dark");
      window.localStorage.setItem("cb-palette", "violet");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
    });

    const fixturesWithUnverified = [
      ...buildDefaultFixtures(),
      makeContest({
        id: "Codeforces:999888",
        platform: "Codeforces",
        name: "CF Missing Link Round",
        url: "", // unverified URL must render "Link unavailable", never homepage
        startMs: BASE_NOW + 3 * HOUR,
        durationSec: 7200,
      }),
    ];

    await mockApi(page, () => ({
      contests: fixturesWithUnverified,
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));

    const diag = attachDiagnostics(page);
    await page.goto("/", { waitUntil: "networkidle" });

    // Zero 60-second rings on dashboard or Focus Mode
    await expect(page.locator(".countdown-ring, .focus-ring-svg")).toHaveCount(0);

    // Single-list marquee (no duplicate platform entries)
    const marqueeTexts = await page
      .getByRole("region", { name: "Supported platforms" })
      .locator(".marquee-single-track > div")
      .allTextContents();
    expect(new Set(marqueeTexts).size).toBe(marqueeTexts.length);

    // Time Ribbon: default 7d, hides >48h, no clash bands, sticky non-truncated platform names
    const ribbon = page.locator(".time-ribbon");
    await expect(ribbon).toBeVisible();
    await expect(ribbon.getByRole("button", { name: "7d", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(ribbon).not.toContainText("ICPC 2026 Online Challenge 2");
    await expect(ribbon.locator(".ribbon-clash-band")).toHaveCount(0);

    const railOverflow = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>(".ribbon-rail-name")).some(
        (el) => el.scrollWidth > el.clientWidth + 1
      )
    );
    expect(railOverflow, "Ribbon platform rail labels never truncate").toBe(false);

    // EST. contest reminder button is disabled cleanly
    const estRow = page.locator(".timetable-view .contest-row[data-contest-id='LeetCode:est-weekly-533']");
    await expect(
      estRow.getByRole("button", { name: /Notifications disabled for estimated contest/i })
    ).toBeDisabled();

    // Unverified direct URL shows "Link unavailable" cleanly (not codeforces.com homepage)
    const noUrlRow = page.locator(".timetable-view .contest-row[data-contest-id='Codeforces:999888']");
    await expect(noUrlRow.locator("[aria-label*='Link unavailable']")).toBeVisible();

    await assertCleanPage(page, diag);
    await ctx.close();

    // Mobile 390x844: Time Ribbon lives behind Timeline tab
    const mCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      timezoneId: "Asia/Kolkata",
    });
    const mPage = await mCtx.newPage();
    await mPage.clock.install({ time: BASE_NOW });
    await mPage.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "dark");
      window.localStorage.setItem("cb-palette", "violet");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
    });
    await mockApi(mPage, () => ({
      contests: buildDefaultFixtures(),
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));
    const mDiag = attachDiagnostics(mPage);
    await mPage.goto("/");
    await expect(mPage.locator(".time-ribbon")).not.toBeVisible();
    await mPage.getByRole("tab", { name: "Timeline" }).click();
    await expect(mPage.locator(".time-ribbon")).toBeVisible();
    await mPage.screenshot({ path: path.join(SCREENS_DIR, "mobile-390-timeline-dark.png") });
    await assertCleanPage(mPage, mDiag);
    await mCtx.close();
  });

  test("1B palettes (copper, violet, forest, arctic & graphite) pass axe AA contrast in light & dark", async ({
    browser,
  }) => {
    for (const palette of ["copper", "violet", "forest", "arctic", "graphite"] as const) {
      for (const theme of ["dark", "light"] as const) {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 },
          timezoneId: "Asia/Kolkata",
        });
        const page = await context.newPage();
        await page.clock.install({ time: BASE_NOW });
        await page.addInitScript(
          ({ t, p }) => {
            window.localStorage.setItem("cb-theme", t);
            window.localStorage.setItem("cb-palette", p);
            window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
          },
          { t: theme, p: palette }
        );
        await mockApi(page, () => ({
          contests: buildDefaultFixtures(),
          serverTime: BASE_NOW,
          cachedAt: new Date(BASE_NOW).toISOString(),
          status: { primary: "ok", supplemental: "ok" },
        }));

        const diag = attachDiagnostics(page);
        await page.goto("/");
        await page.clock.runFor(450);

        await expect(page.locator("html")).toHaveAttribute("data-palette", palette);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

        await page.screenshot({
          path: path.join(SCREENS_DIR, `palette-${palette}-${theme}-1440.png`),
        });

        await assertCleanPage(page, diag);
        await context.close();
      }
    }
  });

  test("1C sidebar routes, favorite star, calendar, signed-out honesty & settings palette swap", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await context.newPage();
    await page.clock.install({ time: BASE_NOW });
    await page.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "dark");
      window.localStorage.setItem("cb-palette", "violet");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
    });

    await mockApi(page, () => ({
      contests: buildDefaultFixtures(),
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));

    const diag = attachDiagnostics(page);
    await page.goto("/", { waitUntil: "networkidle" });

    // Topbar signed-out auth state (Run 2 upgraded to an active Google OAuth sign-in button)
    await expect(page.getByRole("button", { name: /Sign in with Google/i })).toBeVisible();

    // Star a contest row -> appears on /favorites
    const row = page.locator(".timetable-view .contest-row[data-contest-id='AtCoder:abc488']");
    await row.getByRole("button", { name: /Favorite AtCoder Beginner Contest 488/i }).click();

    await page.getByLabel("Primary sidebar").getByRole("link", { name: /^Favorites/ }).click();
    await expect(page).toHaveURL(/\/favorites$/);
    await expect(page.locator("h1:visible")).toContainText("Favorites");
    await expect(page.getByRole("table", { name: "Favorite contests" })).toContainText(
      "AtCoder Beginner Contest 488"
    );

    // Check remaining real routes cleanly
    await page.waitForLoadState("networkidle");
    for (const route of ["/contests", "/calendar", "/reminders", "/history", "/focus", "/profile", "/settings"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      await expect(page.locator("h1:visible")).toBeVisible();
    }

    // Verify Settings palette switcher swaps data-palette to forest
    await page.getByRole("button", { name: /Midnight Forest/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-palette", "forest");
    await page.waitForLoadState("networkidle");

    await assertCleanPage(page, diag);
    await context.close();
  });

  test("Run 2 & Polish: Reminders redesign, Date-synced Timeline + Calendar, Long-running, Focus Practice-before & Copper palette", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await context.newPage();
    await page.clock.install({ time: BASE_NOW });
    await page.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "dark");
      window.localStorage.setItem("cb-palette", "copper");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
    });

    await mockApi(page, () => ({
      contests: buildDefaultFixtures(),
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));

    const diag = attachDiagnostics(page);
    await page.goto("/", { waitUntil: "networkidle" });

    // No duplicate wordmark in desktop top header
    const desktopHeaderBrandVisible = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>(".app-main-col .site-header .bell-logo");
      return el ? getComputedStyle(el).display !== "none" : false;
    });
    expect(desktopHeaderBrandVisible, "Desktop top bar must not duplicate ContestBell logo").toBe(false);

    // Long-running section: no green .state-live background tint, subtle Long-running badge, 32px gap before bottom timeline
    const longRow = page.locator("#section-long-running .timetable-view .contest-row").first();
    await expect(longRow).not.toHaveClass(/state-live/);
    await expect(longRow).toContainText("Long-running");

    // Signed-out Hero: clicking Remind me opens sign-in prompt; Calendar and .ics remain directly usable
    const hero = page.locator("section[aria-label^='Featured contest:']");
    await hero.getByRole("button", { name: /Remind me for/i }).click();
    const heroRemindDialog = page.getByRole("dialog", { name: /Sign in required/i });
    await expect(heroRemindDialog).toContainText("Sign in with Google to get reminders");
    await expect(heroRemindDialog.getByRole("button", { name: /Sign in with Google/i })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(hero.getByRole("button", { name: /Add to Google Calendar/i })).toBeEnabled();
    await expect(hero.getByRole("button", { name: /Download \.ics/i })).toBeEnabled();

    // Date-synced CalendarMiniMonth + Timeline (7d / 24h / 30d + non-today date selection)
    const calendar = page.getByLabel("Calendar mini-month");
    const ribbon = page.locator(".time-ribbon");
    await expect(ribbon).toContainText("in this range");
    await ribbon.screenshot({ path: path.join(SCREENS_DIR, "timeline-7d.png") });

    // Click non-today date Dec 9 (where Weekly Contest 533 starts in fixtures)
    await calendar.getByRole("button", { name: /^9 \(2026-12-09\)/ }).click();
    await expect(calendar.getByLabel("Contests on 2026-12-09")).toContainText("Weekly Contest 533");
    await calendar.screenshot({ path: path.join(SCREENS_DIR, "calendar-selected.png") });

    // Switch timeline to 24h on non-today Dec 9 -> must NOT show NOW marker & must show Dec 9 contests
    await ribbon.getByRole("button", { name: "24h", exact: true }).click();
    await expect(ribbon).toContainText("1 contest in this range");
    await expect(ribbon.locator(".ribbon-playhead")).toHaveCount(0);
    await ribbon.screenshot({ path: path.join(SCREENS_DIR, "timeline-24h-nontoday.png") });

    // Switch to 30d -> verify clean bounds & no overflow outside .time-ribbon
    await ribbon.getByRole("button", { name: "30d", exact: true }).click();
    await expect(ribbon).toContainText("contests in this range");
    await ribbon.screenshot({ path: path.join(SCREENS_DIR, "timeline-30d.png") });

    const ribbonBoundsOk = await page.evaluate(() => {
      const r = document.querySelector(".time-ribbon")?.getBoundingClientRect();
      return r ? r.right <= window.innerWidth + 1 : false;
    });
    expect(ribbonBoundsOk, "Timeline card must not overflow").toBe(true);

    // Focus Mode "Practice before this contest" for Codeforces (active Hero)
    await hero.getByRole("button", { name: /Start Focus Mode/i }).click();
    const dialog = page.getByRole("dialog", { name: /Focus mode:/i });
    const practiceSection = dialog.getByLabel("Practice before this contest");
    await expect(practiceSection).toContainText("Codeforces Round 997");
    await expect(practiceSection).toContainText("Open problems");
    await practiceSection.getByRole("button", { name: "Mark practiced" }).first().click();
    await expect(practiceSection.getByRole("button", { name: "Practiced" }).first()).toHaveAttribute("aria-pressed", "true");
    await page.screenshot({ path: path.join(SCREENS_DIR, "focus-practice-codeforces.png") });
    await page.keyboard.press("Escape");

    // Focus Mode "Practice before this contest" for CodeChef Starters 268
    const ccRow = page.locator(".timetable-view .contest-row[data-contest-id='CodeChef:START268']");
    await ccRow.getByRole("button", { name: /Focus mode for Starters 268/i }).click();
    const ccDialog = page.getByRole("dialog", { name: /Focus mode: Starters 268/i });
    const ccPractice = ccDialog.getByLabel("Practice before this contest");
    await expect(ccPractice).toContainText("Starters 267");
    await expect(ccPractice).toContainText("Starters 266");
    await expect(ccPractice).toContainText("Starters 265");
    await page.screenshot({ path: path.join(SCREENS_DIR, "focus-practice-codechef.png") });
    await page.keyboard.press("Escape");

    // Signed-out /reminders page checks: exact header copy, sign-in prompt, no test button, Calendar/.ics note
    await page.goto("/reminders", { waitUntil: "networkidle" });
    await expect(page).toHaveTitle("My Reminders · ContestBell");
    await expect(page.locator("h1:visible")).toContainText("My Reminders");
    await expect(page.locator("body")).toContainText(
      "Sign in to get reminders. In-tab alerts work while ContestBell is open; turn on Background alerts to be notified even when the tab is closed. Calendar and .ics exports work for everyone."
    );
    const remSignInCard = page.getByLabel("Sign in to get reminders");
    await expect(remSignInCard).toContainText("Sign in with Google to get reminders");
    await expect(remSignInCard.getByRole("button", { name: /Sign in with Google/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Send test notification/i })).toHaveCount(0);
    await expect(page.getByLabel("Calendar and .ics exports")).toContainText(
      "Calendar and .ics exports work without an account"
    );
    // Zero dev jargon or "coming soon" visible
    const remText = await page.locator("body").innerText();
    expect(remText).not.toContain("VAPID");
    expect(remText).not.toContain(".env.local");
    expect(remText.toLowerCase()).not.toContain("coming soon");

    await page.screenshot({ path: path.join(SCREENS_DIR, "run2-reminders-dark-1440.png") });

    // /profile + /auth/callback checks
    await page.goto("/profile", { waitUntil: "networkidle" });
    const signInSection = page.getByLabel("Sign-in status");
    const authConfiguredAttr = await signInSection.getAttribute("data-auth-configured");
    expect(["true", "false"]).toContain(authConfiguredAttr);
    const expectedAuthGateStatus = authConfiguredAttr === "true" ? 401 : 503;

    await expect(
      signInSection.getByRole("button", { name: /Sign in with Google/i })
    ).toBeVisible();
    await expect(signInSection).toContainText("Only your name, email, and profile photo are saved.");

    await page.goto("/auth/callback?error=access_denied&error_description=User+cancelled", {
      waitUntil: "networkidle",
    });
    await expect(page).toHaveURL(/\/profile\?auth_error=/);
    await expect(page.locator(".setup-banner[role='alert']")).toContainText("User cancelled");

    // Pre-launch legal pages, footer links, /about accuracy, and unauthenticated delete guard
    const footerNav = page.locator("footer nav[aria-label='Footer links']");
    await expect(footerNav.getByRole("link", { name: "Privacy" })).toBeVisible();
    await expect(footerNav.getByRole("link", { name: "Terms" })).toBeVisible();
    await expect(footerNav.getByRole("link", { name: "About & data sources" })).toBeVisible();

    await footerNav.getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.locator("h1:visible")).toContainText("Privacy Policy");
    const privacyText = await page.locator("body").innerText();
    expect(privacyText).toContain("Delete my account data");
    expect(privacyText).toContain("Contact: thedevasanth@gmail.com");
    await expect(page.locator("main a[href='mailto:thedevasanth@gmail.com']:visible")).toBeVisible();
    expect(privacyText.toLowerCase()).not.toContain("your-address");
    expect(privacyText.toUpperCase()).not.toContain("FILL IN");
    expect(privacyText.toLowerCase()).not.toContain("clist");
    expect(privacyText.toLowerCase()).not.toContain("localhost");
    expect(privacyText).not.toContain(".env.local");
    await assertCleanPage(page, diag);

    await page.locator("footer nav[aria-label='Footer links']").getByRole("link", { name: "Terms" }).click();
    await expect(page).toHaveURL(/\/terms$/);
    await expect(page.locator("h1:visible")).toContainText("Terms of Service");
    const termsText = await page.locator("body").innerText();
    expect(termsText).toContain("Contact: thedevasanth@gmail.com");
    await expect(page.locator("main a[href='mailto:thedevasanth@gmail.com']:visible")).toBeVisible();
    expect(termsText.toLowerCase()).not.toContain("your-address");
    expect(termsText.toUpperCase()).not.toContain("FILL IN");
    expect(termsText.toLowerCase()).not.toContain("clist");
    expect(termsText.toLowerCase()).not.toContain("localhost");
    await assertCleanPage(page, diag);

    await page.goto("/about", { waitUntil: "networkidle" });
    await expect(page.locator("body")).toContainText("Accounts are completely optional.");
    await expect(page.locator("body")).toContainText("Clist.by");
    expect(diag.consoleErrors, "No console errors").toEqual([]);
    expect(diag.consoleWarnings, "No console warnings").toEqual([]);
    expect(diag.pageErrors, "No page errors").toEqual([]);
    expect(diag.failedRequests, "No failed requests").toEqual([]);

    // Environment-aware strict status checks: 401 when Supabase is configured, 503 when unconfigured (never 200 or other 5xx)
    const delRes = await page.request.delete("/api/account/delete");
    expect(delRes.status()).toBe(expectedAuthGateStatus);

    const pushSubPost = await page.request.post("/api/push/subscribe", { data: {} });
    expect(pushSubPost.status()).toBe(expectedAuthGateStatus);

    const pushSubDel = await page.request.delete("/api/push/subscribe", { data: {} });
    expect(pushSubDel.status()).toBe(expectedAuthGateStatus);

    const pushTestPost = await page.request.post("/api/push/test");
    expect(pushTestPost.status()).toBe(expectedAuthGateStatus);

    const pushHealthRes = await page.request.get("/api/push/health");
    expect(pushHealthRes.status()).toBe(200);
    const pushHealthJson = (await pushHealthRes.json()) as {
      authenticated: boolean;
      serverConfig: {
        vapidConfigured: boolean;
        cronSecretConfigured: boolean;
        secretKeyConfigured: boolean;
      };
    };
    expect(pushHealthJson.authenticated).toBe(false);
    expect(typeof pushHealthJson.serverConfig.vapidConfigured).toBe("boolean");
    expect(typeof pushHealthJson.serverConfig.cronSecretConfigured).toBe("boolean");
    expect(typeof pushHealthJson.serverConfig.secretKeyConfigured).toBe("boolean");

    // Dispatcher endpoint rejects unauthenticated requests (GET & POST) + sw.js/manifest.json serve cleanly
    const dispatchPost = await page.request.post("/api/notifications/dispatch");
    expect(dispatchPost.status()).toBe(401);
    const dispatchGet = await page.request.get("/api/notifications/dispatch");
    expect(dispatchGet.status()).toBe(401);

    const swRes = await page.request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    expect(swRes.headers()["cache-control"] ?? "").toContain("no-cache");
    const swBodyTop = await swRes.text();
    expect(swBodyTop).toContain("showNotification");
    expect(swBodyTop).toContain("pushsubscriptionchange");

    const manifestRes = await page.request.get("/manifest.json");
    expect(manifestRes.status()).toBe(200);
    const manifestJson = (await manifestRes.json()) as {
      start_url?: string;
      scope?: string;
      icons?: { sizes: string }[];
    };
    expect(manifestJson.start_url).toBe("/");
    expect(manifestJson.scope).toBe("/");
    expect(manifestJson.icons?.some((i) => i.sizes === "192x192")).toBe(true);
    expect(manifestJson.icons?.some((i) => i.sizes === "512x512")).toBe(true);

    await context.close();

    // Mobile 390px light check on /reminders + Copper light theme
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      timezoneId: "Asia/Kolkata",
    });
    const mPage = await mobileCtx.newPage();
    await mPage.clock.install({ time: BASE_NOW });
    await mPage.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "light");
      window.localStorage.setItem("cb-palette", "copper");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
    });
    await mockApi(mPage, () => ({
      contests: buildDefaultFixtures(),
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));
    const mDiag = attachDiagnostics(mPage);
    await mPage.goto("/reminders", { waitUntil: "networkidle" });
    await expect(mPage.locator("h1:visible")).toContainText("My Reminders");
    await expect(mPage.getByLabel("Sign in to get reminders")).toContainText(
      "Sign in with Google to get reminders"
    );
    await expect(
      mPage.getByLabel("Sign in to get reminders").getByRole("button", { name: /Sign in with Google/i })
    ).toBeVisible();
    await expect(mPage.getByRole("button", { name: /Send test notification/i })).toHaveCount(0);
    await mPage.screenshot({ path: path.join(SCREENS_DIR, "run2-reminders-light-390.png") });
    await assertCleanPage(mPage, mDiag);

    // Light mobile check for /privacy and footer links
    await mPage.goto("/privacy", { waitUntil: "networkidle" });
    await expect(mPage.locator("h1:visible")).toContainText("Privacy Policy");
    await assertCleanPage(mPage, mDiag);
    await mobileCtx.close();
  });

  test("Mega Pass: mocked-clock reminders, bell dropdown, test notification, /profile redesign & /api/health", async ({
    browser,
  }) => {
    // 1. Mocked-clock in-tab notification + header bell dropdown + /api/health + /profile screenshots
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await ctx.newPage();
    await page.clock.install({ time: BASE_NOW });

    const contestStartMs = BASE_NOW + 20 * 60 * 1000; // starts in 20m -> 15m lead triggers in 5m
    const notifFixtures = [
      ...buildDefaultFixtures().filter((c) => c.id !== "Codeforces:2293"),
      {
        id: "Codeforces:2293",
        platform: "Codeforces",
        name: "Codeforces Round 999 (Div. 2)",
        url: "https://codeforces.com/contest/2293",
        startMs: contestStartMs,
        endMs: contestStartMs + 7200_000,
        startTime: new Date(contestStartMs).toISOString(),
        endTime: new Date(contestStartMs + 7200_000).toISOString(),
        durationSec: 7200,
        status: "upcoming" as const,
        kind: "rated" as const,
        confidence: "confirmed" as const,
        source: "official" as const,
      },
    ];

    await page.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "dark");
      window.localStorage.setItem("cb-palette", "copper");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
      window.localStorage.setItem(
        "cb-reminders",
        JSON.stringify(["Codeforces:2293", "Codeforces:2291", "LeetCode:est-532"])
      );
      window.localStorage.setItem(
        "cb-reminder-offsets",
        JSON.stringify({
          "Codeforces:2293": ["15m"],
          "Codeforces:2291": ["15m"],
          "LeetCode:est-532": ["15m"],
        })
      );
      window.localStorage.setItem("cb-muted-contests", JSON.stringify(["Codeforces:2291"]));

      const calls: { title: string; body: string }[] = [];
      (window as unknown as { __notifCalls: typeof calls }).__notifCalls = calls;
      (window as unknown as { __permRequests: number }).__permRequests = 0;
      class FakeNotification {
        static permission: NotificationPermission = "default";
        static async requestPermission(): Promise<NotificationPermission> {
          (window as unknown as { __permRequests: number }).__permRequests += 1;
          return "granted";
        }
        constructor(title: string, opts?: NotificationOptions) {
          calls.push({ title, body: opts?.body ?? "" });
        }
      }
      Object.defineProperty(window, "Notification", {
        value: FakeNotification,
        configurable: true,
      });
    });

    let simulatedServerNow = BASE_NOW;
    await mockApi(page, () => ({
      contests: notifFixtures,
      serverTime: simulatedServerNow,
      cachedAt: new Date(simulatedServerNow).toISOString(),
      status: { primary: "ok", supplemental: "error" },
      sourceHealth: {
        primary: { status: "ok", lastSuccessAt: new Date(simulatedServerNow).toISOString(), contestCount: 3 },
        supplemental: {
          status: "stale",
          lastSuccessAt: new Date(simulatedServerNow - 12 * 60_000).toISOString(),
          contestCount: 5,
        },
      },
    }));

    const diag = attachDiagnostics(page);
    await page.goto("/", { waitUntil: "networkidle" });

    // Stale source label is visible in StatusBar
    await expect(page.getByLabel("Data status")).toContainText("Showing saved data");

    // /api/health endpoint check (never exposes provider names or secrets)
    const healthRes = await page.request.get("/api/health");
    const healthText = await healthRes.text();
    expect(healthText.toLowerCase()).not.toContain("clist");
    const healthJson = JSON.parse(healthText) as {
      status: string;
      sources: { primary: unknown; supplemental: unknown };
      totalContests: number;
      checkedAt: string;
    };
    expect(["ok", "degraded", "failing"]).toContain(healthJson.status);
    expect(healthJson.sources).toHaveProperty("primary");
    expect(healthJson.sources).toHaveProperty("supplemental");
    expect(typeof healthJson.totalContests).toBe("number");
    expect(typeof healthJson.checkedAt).toBe("string");

    // Signed-out dashboard keeps static "ContestBell" title even when pre-login cb-reminders exist within 24h
    await expect(page).toHaveTitle("ContestBell");

    // Advance 5m 10s across 15m boundary -> signed-out engine MUST NOT fire or call requestPermission
    simulatedServerNow += 5 * 60_000 + 10_000;
    await page.clock.fastForward(5 * 60_000 + 10_000);
    await page.clock.runFor(1500);

    simulatedServerNow += 20_000;
    await page.clock.fastForward(20_000);
    await page.clock.runFor(1500);

    const signedOutStats = await page.evaluate(() => ({
      notifCalls: (window as unknown as { __notifCalls: unknown[] }).__notifCalls.length,
      permRequests: (window as unknown as { __permRequests: number }).__permRequests,
    }));
    expect(signedOutStats.notifCalls).toBe(0);
    expect(signedOutStats.permRequests).toBe(0);

    // Header bell has NO unread dot and opens the friendly sign-in prompt
    await expect(page.getByTestId("header-bell-dot")).toHaveCount(0);
    await page.getByRole("button", { name: /Notifications and reminders/i }).click();
    const dropdown = page.getByRole("dialog", { name: "Notifications dropdown" });
    await expect(dropdown).toContainText("Sign in with Google to get reminders");
    await expect(dropdown.getByRole("button", { name: /Sign in with Google/i })).toBeVisible();
    await page.keyboard.press("Escape");

    // /reminders when signed out: shows sign-in prompt, never triggers requestPermission
    await page.goto("/reminders", { waitUntil: "networkidle" });
    await expect(page).toHaveTitle("My Reminders · ContestBell");
    await expect(page.getByLabel("Sign in to get reminders")).toContainText(
      "Sign in with Google to get reminders"
    );
    await expect(page.getByRole("button", { name: /Send test notification/i })).toHaveCount(0);

    const permAfterReminders = await page.evaluate(
      () => (window as unknown as { __permRequests: number }).__permRequests
    );
    expect(permAfterReminders).toBe(0);

    // /calendar static title check
    await page.goto("/calendar", { waitUntil: "networkidle" });
    await expect(page).toHaveTitle("Calendar · ContestBell");

    // /settings static title + "Show countdown in tab title" toggle default ON + persistence
    await page.goto("/settings", { waitUntil: "networkidle" });
    await expect(page).toHaveTitle("Settings · ContestBell");
    const tabTitleToggle = page.getByRole("button", { name: "Show countdown in tab title" });
    await expect(tabTitleToggle).toHaveAttribute("aria-pressed", "true");
    await tabTitleToggle.click();
    await expect(tabTitleToggle).toHaveAttribute("aria-pressed", "false");
    await page.reload({ waitUntil: "networkidle" });
    await expect(
      page.getByRole("button", { name: "Show countdown in tab title" })
    ).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "Show countdown in tab title" }).click();
    await expect(
      page.getByRole("button", { name: "Show countdown in tab title" })
    ).toHaveAttribute("aria-pressed", "true");

    // Redesigned /profile page: static title, signed-out summary, dark screenshot
    await page.goto("/profile", { waitUntil: "networkidle" });
    await expect(page).toHaveTitle("Profile · ContestBell");
    await expect(page.getByLabel("Workspace storage summary")).toContainText(
      "Sign in with Google to get reminders"
    );
    await expect(page.getByLabel("Your recent activity")).toContainText(
      "Star a contest or set a reminder to see it here"
    );
    await expect(page.getByLabel("Danger zone")).toBeVisible();
    await page.screenshot({ path: path.join(SCREENS_DIR, "profile-dark-1440.png") });
    await assertCleanPage(page, diag);
    await ctx.close();

    // 2. Light /profile & /settings palette screenshots (without triggering Notification permission when signed out)
    const lightCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const dPage = await lightCtx.newPage();
    await dPage.clock.install({ time: BASE_NOW });
    await dPage.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "light");
      window.localStorage.setItem("cb-palette", "copper");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
      (window as unknown as { __permRequests: number }).__permRequests = 0;
      class DeniedNotification {
        static permission: NotificationPermission = "denied";
        static async requestPermission(): Promise<NotificationPermission> {
          (window as unknown as { __permRequests: number }).__permRequests += 1;
          return "denied";
        }
      }
      Object.defineProperty(window, "Notification", {
        value: DeniedNotification,
        configurable: true,
      });
    });
    await mockApi(dPage, () => ({
      contests: buildDefaultFixtures(),
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));
    const dDiag = attachDiagnostics(dPage);

    await dPage.goto("/reminders", { waitUntil: "networkidle" });
    await expect(dPage.getByLabel("Sign in to get reminders")).toContainText(
      "Sign in with Google to get reminders"
    );
    expect(
      await dPage.evaluate(() => (window as unknown as { __permRequests: number }).__permRequests)
    ).toBe(0);

    await dPage.goto("/profile", { waitUntil: "networkidle" });
    await expect(dPage.getByLabel("Your recent activity")).toContainText(
      "Star a contest or set a reminder to see it here"
    );
    await dPage.screenshot({ path: path.join(SCREENS_DIR, "profile-light-1440.png") });
    await assertCleanPage(dPage, dDiag);

    await dPage.goto("/settings", { waitUntil: "networkidle" });
    await expect(dPage.getByLabel("Color palette")).toContainText("Arctic Cyan");
    await expect(dPage.getByLabel("Color palette")).toContainText("Graphite Amber");
    await dPage.screenshot({ path: path.join(SCREENS_DIR, "settings-palettes-light-1440.png") });
    await lightCtx.close();

    // 3. Mobile 390px dark & light screenshots for /profile and /reminders
    for (const theme of ["dark", "light"] as const) {
      const mCtx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        timezoneId: "Asia/Kolkata",
      });
      const mPage = await mCtx.newPage();
      await mPage.clock.install({ time: BASE_NOW });
      await mPage.addInitScript(
        ({ t }) => {
          window.localStorage.setItem("cb-theme", t);
          window.localStorage.setItem("cb-palette", "copper");
          window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
        },
        { t: theme }
      );
      await mockApi(mPage, () => ({
        contests: buildDefaultFixtures(),
        serverTime: BASE_NOW,
        cachedAt: new Date(BASE_NOW).toISOString(),
        status: { primary: "ok", supplemental: "ok" },
      }));
      const mDiag = attachDiagnostics(mPage);
      await mPage.goto("/profile", { waitUntil: "networkidle" });
      await mPage.screenshot({ path: path.join(SCREENS_DIR, `profile-${theme}-390.png`) });
      await assertCleanPage(mPage, mDiag);
      await mCtx.close();
    }
  });
});

test.describe("Bell sound, notification permission UX, and multi-viewport card alignment", () => {
  test("verifies sw.js push options, settings sound copy & status badge, equal card heights, and zero overflow across 390/768/1024/1440", async ({
    browser,
  }) => {
    // 1. SW options + Settings copy + Blocked/Unsupported notification states
    const settingsCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: "Asia/Kolkata",
    });
    const sPage = await settingsCtx.newPage();
    await sPage.clock.install({ time: BASE_NOW });
    await sPage.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "dark");
      window.localStorage.setItem("cb-palette", "copper");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
      class DeniedNotification {
        static permission: NotificationPermission = "denied";
        static async requestPermission(): Promise<NotificationPermission> {
          return "denied";
        }
      }
      Object.defineProperty(window, "Notification", {
        value: DeniedNotification,
        configurable: true,
      });
    });
    await mockApi(sPage, () => ({
      contests: buildDefaultFixtures(),
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));
    const sDiag = attachDiagnostics(sPage);

    const swRes = await sPage.request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    const swBody = await swRes.text();
    const swCode = swBody.replace(/\/\/[^\n]*/g, "");
    expect(swCode).toContain("vibrate: [200, 100, 200]");
    expect(swCode).toContain("requireInteraction: false");
    expect(swCode).toContain("silent: false");
    expect(swCode).not.toMatch(/silent:\s*true/);

    await sPage.goto("/settings", { waitUntil: "networkidle" });
    await expect(sPage.locator("body")).toContainText(
      "Bell sound plays while ContestBell is open. When closed, your device's notification sound is used."
    );
    await expect(sPage.getByTestId("settings-notif-status")).toHaveText("Blocked");
    await expect(sPage.locator("body")).toContainText(
      "Click the lock or site-settings icon in your address bar"
    );

    // Equal height check for palette cards in the same visual row at 1440px
    const paletteRowDiffs = await sPage.evaluate(() => {
      const cards = Array.from(
        document.querySelectorAll<HTMLElement>('[aria-label="Color palette"] button.detail-stat-card')
      );
      const byTop = new Map<number, number[]>();
      for (const el of cards) {
        const r = el.getBoundingClientRect();
        const top = Math.round(r.top / 4) * 4;
        byTop.set(top, [...(byTop.get(top) ?? []), r.height]);
      }
      return Array.from(byTop.values()).map((hs) => Math.max(...hs) - Math.min(...hs));
    });
    expect(paletteRowDiffs.length).toBeGreaterThan(0);
    for (const diff of paletteRowDiffs) {
      expect(diff, "Settings palette cards in same row have equal height").toBeLessThanOrEqual(2);
    }

    await sPage.goto("/profile", { waitUntil: "networkidle" });
    const profileRowDiffs = await sPage.evaluate(() => {
      const cards = Array.from(
        document.querySelectorAll<HTMLElement>('[data-testid="profile-summary-grid"] > a')
      );
      const byTop = new Map<number, number[]>();
      for (const el of cards) {
        const r = el.getBoundingClientRect();
        const top = Math.round(r.top / 4) * 4;
        byTop.set(top, [...(byTop.get(top) ?? []), r.height]);
      }
      return Array.from(byTop.values()).map((hs) => Math.max(...hs) - Math.min(...hs));
    });
    expect(profileRowDiffs.length).toBeGreaterThan(0);
    for (const diff of profileRowDiffs) {
      expect(diff, "Profile summary cards in same row have equal height").toBeLessThanOrEqual(2);
    }
    await assertCleanPage(sPage, sDiag);
    await settingsCtx.close();

    // 2. Dashboard, detail, and reminders across 390, 768, 1024, 1440 in dark & light
    const viewports = [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 900 },
      { width: 1440, height: 900 },
    ] as const;

    for (const theme of ["dark", "light"] as const) {
      for (const vp of viewports) {
        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          timezoneId: "Asia/Kolkata",
        });
        const page = await ctx.newPage();
        await page.clock.install({ time: BASE_NOW });
        await page.addInitScript(
          ({ t }) => {
            window.localStorage.setItem("cb-theme", t);
            window.localStorage.setItem("cb-palette", "copper");
            window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
          },
          { t: theme }
        );
        await mockApi(page, () => ({
          contests: buildDefaultFixtures(),
          serverTime: BASE_NOW,
          cachedAt: new Date(BASE_NOW).toISOString(),
          status: { primary: "ok", supplemental: "ok" },
        }));
        const diag = attachDiagnostics(page);

        await page.goto("/", { waitUntil: "networkidle" });
        await expect(page.getByTestId("dashboard-stat-grid")).toBeVisible();

        // Equal height check for top 3 stat cards and 4 quick-action buttons
        const dashHeights = await page.evaluate(() => {
          const statHs = Array.from(
            document.querySelectorAll<HTMLElement>('[data-testid="dashboard-stat-grid"] > div')
          ).map((el) => el.getBoundingClientRect().height);
          const qaHs = Array.from(
            document.querySelectorAll<HTMLElement>('[data-testid="quick-actions-grid"] > *')
          ).map((el) => el.getBoundingClientRect().height);
          const signInBtn = document.querySelector<HTMLElement>(
            'header button[aria-label="Sign in with Google"]'
          );
          const signInHeight = signInBtn && signInBtn.offsetWidth > 0 ? signInBtn.getBoundingClientRect().height : 0;
          const headerClipped = Array.from(
            document.querySelectorAll<HTMLElement>("header button, header a")
          )
            .filter((el) => el.offsetWidth > 0 && el.offsetHeight > 0)
            .some((el) => el.getBoundingClientRect().right > window.innerWidth + 1);
          const ribbon = document.querySelector<HTMLElement>('[aria-label="Contest Timeline"]');
          const cal = document.querySelector<HTMLElement>('[aria-label="Calendar mini-month"]');
          const bottomDiff =
            ribbon && cal && ribbon.offsetWidth > 0 && cal.offsetWidth > 0
              ? Math.abs(ribbon.getBoundingClientRect().height - cal.getBoundingClientRect().height)
              : 0;
          return {
            statDiff: statHs.length ? Math.max(...statHs) - Math.min(...statHs) : 0,
            qaDiff: qaHs.length ? Math.max(...qaHs) - Math.min(...qaHs) : 0,
            signInHeight,
            headerClipped,
            bottomDiff,
          };
        });

        expect(dashHeights.statDiff, `${vp.width} ${theme} stat cards equal height`).toBeLessThanOrEqual(2);
        expect(dashHeights.qaDiff, `${vp.width} ${theme} quick-actions equal height`).toBeLessThanOrEqual(2);
        expect(dashHeights.headerClipped, `${vp.width} ${theme} no clipped header controls`).toBe(false);
        if (vp.width >= 768) {
          expect(dashHeights.signInHeight, `${vp.width} header Sign-in single line`).toBeLessThanOrEqual(42);
        }
        if (vp.width >= 1440) {
          expect(dashHeights.bottomDiff, "1440 timeline and calendar equal height").toBeLessThanOrEqual(2);
        }

        await page.screenshot({
          path: path.join(SCREENS_DIR, `after-home-${vp.width}-${theme}.png`),
        });
        await assertCleanPage(page, diag);

        if (vp.width === 390 || vp.width === 1440) {
          const heroHref = await page
            .locator("a.hero-title-link")
            .first()
            .getAttribute("href");
          expect(heroHref).toBeTruthy();
          await page.goto(heroHref!, { waitUntil: "networkidle" });

          await expect(page.getByLabel("Schedule details")).toBeVisible();
          const detailCheck = await page.evaluate(() => {
            const schedHs = Array.from(
              document.querySelectorAll<HTMLElement>('[aria-label="Schedule details"] > div')
            ).map((el) => el.getBoundingClientRect().height);
            const prevHs = Array.from(
              document.querySelectorAll<HTMLElement>('[aria-label="Previous contests for practice"] ul > li')
            ).map((el) => el.getBoundingClientRect().height);
            return {
              schedDiff: schedHs.length ? Math.max(...schedHs) - Math.min(...schedHs) : 0,
              prevDiff: prevHs.length ? Math.max(...prevHs) - Math.min(...prevHs) : 0,
              overflow: document.documentElement.scrollWidth - window.innerWidth,
            };
          });
          expect(detailCheck.overflow, `${vp.width} detail overflow`).toBeLessThanOrEqual(0);
          if (vp.width === 1440) {
            expect(detailCheck.schedDiff, "1440 schedule cards equal height").toBeLessThanOrEqual(2);
            expect(detailCheck.prevDiff, "1440 previous contest rows equal height").toBeLessThanOrEqual(2);
          }
          await page.screenshot({
            path: path.join(SCREENS_DIR, `after-detail-${vp.width}-${theme}.png`),
          });

          await page.goto("/reminders", { waitUntil: "networkidle" });
          const remOverflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth
          );
          expect(remOverflow, `${vp.width} reminders overflow`).toBeLessThanOrEqual(0);
          await page.screenshot({
            path: path.join(SCREENS_DIR, `after-reminders-${vp.width}-${theme}.png`),
          });
          await assertCleanPage(page, diag);
        }

        await ctx.close();
      }
    }
  });
});

test.describe("Mobile bugfixes: resume timer sync, push health diagnostics, and portalized Remind bottom sheet", () => {
  test("BUG 1: countdowns recompute immediately and contests revalidate on hidden -> visible + pageshow clock jump", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await ctx.newPage();
    await page.clock.install({ time: BASE_NOW });
    await page.addInitScript(() => {
      window.localStorage.setItem("cb-theme", "dark");
      window.localStorage.setItem("cb-palette", "copper");
      window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
    });

    const startMs = BASE_NOW + 45 * 60 * 1000;
    let simulatedServerNow = BASE_NOW;
    let contestApiRequests = 0;

    await page.route("**/api/contests**", async (route) => {
      contestApiRequests += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          contests: [
            {
              id: "Codeforces:2999",
              platform: "Codeforces",
              name: "Codeforces Resume Sync Round",
              url: "https://codeforces.com/contest/2999",
              startMs,
              endMs: startMs + 7200_000,
              startTime: new Date(startMs).toISOString(),
              endTime: new Date(startMs + 7200_000).toISOString(),
              durationSec: 7200,
              status: "upcoming",
              kind: "rated",
              confidence: "confirmed",
              source: "official",
            },
          ],
          serverTime: simulatedServerNow,
          cachedAt: new Date(simulatedServerNow).toISOString(),
          status: { primary: "ok", supplemental: "ok" },
        }),
      });
    });

    const diag = attachDiagnostics(page);
    await page.goto("/", { waitUntil: "networkidle" });

    const heroTimer = page
      .locator("section[aria-label^='Featured contest:'] [role='timer']")
      .first();
    await expect(heroTimer).toHaveText(/^44:5\d$|^45:00$/);

    const requestsBeforeHide = contestApiRequests;

    // Simulate mobile browser backgrounding the tab/app and suspending timers for 35 minutes
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    simulatedServerNow += 35 * 60 * 1000;
    await page.clock.fastForward(35 * 60 * 1000);

    // Return to foreground: visibilitychange + pageshow + focus
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      window.dispatchEvent(new Event("focus"));
    });

    await page.clock.runFor(400);
    await expect(heroTimer).toHaveText(/^09:5\d$|^10:00$/);
    expect(contestApiRequests, "Resume triggers contest revalidation").toBeGreaterThan(
      requestsBeforeHide
    );

    await assertCleanPage(page, diag);
    await ctx.close();
  });

  test("BUG 2: Notification health panel renders diagnostics on /settings without exposing secrets", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      timezoneId: "Asia/Kolkata",
    });
    const page = await ctx.newPage();
    await page.clock.install({ time: BASE_NOW });
    await mockApi(page, () => ({
      contests: buildDefaultFixtures(),
      serverTime: BASE_NOW,
      cachedAt: new Date(BASE_NOW).toISOString(),
      status: { primary: "ok", supplemental: "ok" },
    }));
    const diag = attachDiagnostics(page);

    await page.goto("/settings", { waitUntil: "networkidle" });
    const panel = page.getByTestId("notification-health-panel");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Notification health");
    await expect(panel).toContainText("Permission");
    await expect(panel).toContainText("Service worker");
    await expect(panel).toContainText("This device subscription");
    await expect(panel).toContainText("Server push config");
    await expect(panel.getByRole("button", { name: /Send test push now/i })).toHaveCount(0);
    await panel.getByRole("button", { name: /Refresh notification health/i }).click();
    await expect(panel).toContainText("Notification health");

    await assertCleanPage(page, diag);
    await ctx.close();
  });

  test("BUG 3: mobile Remind sheet renders in a top-layer body portal unobstructed at 390x844 and 360x740", async ({
    browser,
  }) => {
    const viewports = [
      { width: 390, height: 844 },
      { width: 360, height: 740 },
    ] as const;

    for (const theme of ["dark", "light"] as const) {
      for (const vp of viewports) {
        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          timezoneId: "Asia/Kolkata",
        });
        const page = await ctx.newPage();
        await page.clock.install({ time: BASE_NOW });
        await page.addInitScript(
          ({ t }) => {
            window.localStorage.setItem("cb-theme", t);
            window.localStorage.setItem("cb-palette", "copper");
            window.localStorage.setItem("cb-tz-2", "Asia/Kolkata");
          },
          { t: theme }
        );
        await mockApi(page, () => ({
          contests: buildDefaultFixtures(),
          serverTime: BASE_NOW,
          cachedAt: new Date(BASE_NOW).toISOString(),
          status: { primary: "ok", supplemental: "ok" },
        }));
        const diag = attachDiagnostics(page);

        const assertSheetUnobstructed = async (label: string) => {
          const sheet = page.getByTestId("reminder-signin-sheet");
          await expect(sheet, `${label} sheet visible`).toBeVisible();
          const btn = sheet.getByRole("button", { name: /Sign in with Google/i });
          await expect(btn, `${label} Google button visible`).toBeVisible();

          const probe = await page.evaluate(() => {
            const dialog = document.querySelector<HTMLElement>("[data-testid='reminder-signin-sheet']");
            if (!dialog) return { ok: false, reason: "missing dialog" };
            const signInBtn = Array.from(dialog.querySelectorAll<HTMLElement>("button")).find((b) =>
              /Sign in with Google/i.test(b.textContent ?? "")
            );
            if (!signInBtn) return { ok: false, reason: "missing button" };

            const dRect = dialog.getBoundingClientRect();
            const bRect = signInBtn.getBoundingClientRect();
            const cx = bRect.left + bRect.width / 2;
            const cy = bRect.top + bRect.height / 2;
            const hit = document.elementFromPoint(cx, cy);
            const inHero = Boolean(dialog.closest(".hero-card"));
            const portalWrap = dialog.parentElement;
            const wrapStyle = portalWrap ? getComputedStyle(portalWrap) : null;
            const zIndex = wrapStyle ? Number(wrapStyle.zIndex || 0) : 0;
            const isFixed = wrapStyle?.position === "fixed";

            return {
              ok:
                !inHero &&
                Boolean(portalWrap) &&
                portalWrap?.parentElement === document.body &&
                isFixed &&
                zIndex >= 900 &&
                dRect.top >= 0 &&
                dRect.bottom <= window.innerHeight + 1 &&
                dRect.left >= 0 &&
                dRect.right <= window.innerWidth + 1 &&
                bRect.top >= 0 &&
                bRect.bottom <= window.innerHeight + 1 &&
                Boolean(hit && (hit === signInBtn || signInBtn.contains(hit))),
              inHero,
              parentIsBody: portalWrap?.parentElement === document.body,
              isFixed,
              zIndex,
              dRect: { top: dRect.top, bottom: dRect.bottom, left: dRect.left, right: dRect.right },
              hitTag: hit?.tagName ?? null,
              hitText: hit?.textContent?.trim().slice(0, 40) ?? null,
            };
          });

          expect(probe.ok, `${label} (${vp.width}x${vp.height} ${theme}) probe: ${JSON.stringify(probe)}`).toBe(
            true
          );

          await page.keyboard.press("Escape");
          await expect(sheet).toHaveCount(0);
        };

        await page.goto("/", { waitUntil: "networkidle" });

        // 1. Tap Remind me from Hero card
        const hero = page.locator("section[aria-label^='Featured contest:']");
        await hero.getByRole("button", { name: /Remind me for/i }).click();
        await assertSheetUnobstructed("hero-remind");

        // 2. Tap Remind me from a mobile contest card
        const mobileRemind = page
          .locator(".contest-card-mobile button[aria-label^='Remind me']:not([disabled])")
          .first();
        await mobileRemind.scrollIntoViewIfNeeded();
        await mobileRemind.click();
        await assertSheetUnobstructed("mobile-card-remind");

        // 3. Navigate to /contests and tap Remind me from list view
        await page.goto("/contests", { waitUntil: "networkidle" });
        const listRemind = page
          .locator(
            ".contest-card-mobile button[aria-label^='Remind me']:not([disabled]), .contest-row button[aria-label^='Remind me']:not([disabled])"
          )
          .locator("visible=true")
          .first();
        await listRemind.scrollIntoViewIfNeeded();
        await listRemind.click();
        await assertSheetUnobstructed("all-contests-remind");

        await assertCleanPage(page, diag);
        await ctx.close();
      }
    }
  });
});
