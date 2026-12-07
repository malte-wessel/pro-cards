import { defineConfig, devices } from "@playwright/test";

const FROZEN_TIME = "2026-06-21T12:00:00";
// what every visual project draws with: one pixel per CSS pixel, the light scheme, no motion
const VISUAL = {
  deviceScaleFactor: 1,
  colorScheme: "light" as const,
  reducedMotion: "reduce" as const,
};
const DEVICES = {
  phone: devices["iPhone 15 Pro"],
  tablet: devices["iPad (gen 7)"],
  desktop: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
};

export default defineConfig({
  testDir: "tests",
  testMatch: ["e2e/**/*.spec.ts", "visual/**/*.spec.ts"],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI's runners do nothing else: a worker per core there. Locally Playwright's half of the
  // cores, which is right for the visual run in Docker; `npm run test:e2e` asks for more
  workers: process.env.CI ? "100%" : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  timeout: 30_000,
  // a fixed number of pixels, whatever the screenshot's size (a share of a whole dashboard let a
  // missing picture pass): enough for anti-aliasing, far too few for a moved or missing part
  expect: {
    toHaveScreenshot: {
      maxDiffPixels: Number(process.env.VISUAL_MAX_DIFF ?? 100),
      animations: "disabled",
    },
  },
  // one folder of baselines, no platform suffix: visual tests always run in the Playwright Docker image
  snapshotPathTemplate: "{testDir}/visual/__snapshots__/{arg}{ext}",
  use: {
    baseURL: "http://localhost:4174",
    // recording every test costs a quarter of a run: CI records the retry of a failed test, a
    // local failure is run again with --trace=on
    trace: process.env.CI ? "on-first-retry" : "off",
    timezoneId: "Europe/Berlin",
    locale: "en-GB",
  },
  // the harness built and served as files: a page loads one bundle instead of a hundred modules
  // through the dev server, which also no longer competes with the browsers for the CPU (the
  // integration run takes about half as long); the build is a second or two. Served as they are
  // (scripts/serve.mjs): Vite's preview would gzip the bundle again for every page
  webServer: {
    command:
      "npx vite build tests/harness --outDir dist --emptyOutDir --logLevel warn && node scripts/serve.mjs tests/harness/dist 4174",
    url: "http://localhost:4174/",
    // always its own, freshly built: a server left running from an earlier run would serve an old build
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: [
    {
      name: "integration",
      testMatch: "e2e/**/*.spec.ts",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1000, height: 800 } },
    },
    {
      name: "visual",
      testMatch: "visual/**/*.spec.ts",
      testIgnore: "visual/viewports.spec.ts",
      use: { ...devices["Desktop Chrome"], viewport: { width: 900, height: 700 }, ...VISUAL },
    },
    // the dashboards on a phone, a tablet and a desktop: the device's viewport, touch and mobile
    // (hover: none, pointer: coarse), in Chromium at 1x so the baselines compare the layout
    ...Object.entries(DEVICES).map(([device, use]) => ({
      name: `visual-${device}`,
      testMatch: "visual/viewports.spec.ts",
      metadata: { device },
      use: {
        ...use,
        ...VISUAL,
        browserName: "chromium" as const,
        defaultBrowserType: "chromium" as const,
      },
    })),
  ],
  metadata: { frozenTime: FROZEN_TIME },
});
