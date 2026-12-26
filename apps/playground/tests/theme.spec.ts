import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { expectNoSeriousViolations } from "./helpers";

/**
 * Every playground page, at rest and with its overlays open, in both themes: no serious
 * accessibility violations (which covers text contrast). Screenshots for manual review are
 * written only when SAVE_THEME_SCREENSHOTS=1:
 *
 *   SAVE_THEME_SCREENSHOTS=1 pnpm --filter playground exec playwright test theme   → test-results/theme/<theme>/<page>-<state>.png
 *
 * A new page or overlay goes in STATES, and both themes are checked from then on.
 */
const click = (name: string) => (page: Page) =>
  page.getByRole("button", { name, exact: true }).first().click();

const STATES: Record<string, Record<string, (page: Page) => Promise<unknown>>> = {
  "/": { dialog: click("Create project"), "alert-dialog": click("Delete project") },
  "/sheet": { right: click("Open right"), bottom: click("Open bottom") },
  "/tabs": {},
  "/snippet": {},
  "/kbd": {},
  "/button-group": { menu: click("More share options") },
  "/heatmap": {
    readout: async (page) => {
      const cell = page.locator('#scrub [data-part="cell"]').nth(40);
      await cell.scrollIntoViewIfNeeded();
      await cell.hover();
      await expect(page.locator('#scrub [data-part="readout"]')).toHaveAttribute("data-state", "open");
    },
    filtered: async (page) => {
      await page.locator('#legend [data-level="4"]').hover();
      await expect(page.locator("#basic [data-dim]").first()).toBeAttached();
    },
  },
  "/accordion": {},
  "/avatar": {},
  "/avatar-stack": {
    expanded: async (page) => {
      await page.getByRole("group", { name: "Reviewers" }).getByRole("button").click();
      // The mouse is now over an avatar, so its tooltip opens after a delay.
      await expect(page.getByRole("tooltip")).toBeVisible();
    },
  },
  "/switch": {},
  "/checkbox": {},
  "/radio-group": {},
  "/popover": { open: click("Share"), form: click("Rename") },
  "/tooltip": {
    open: async (page) => {
      await page.getByRole("button", { name: "Instant", exact: true }).hover();
      await expect(page.getByRole("tooltip", { name: "Opens at once" })).toBeVisible();
    },
    rich: async (page) => {
      await page.getByRole("button", { name: "Shortcut", exact: true }).hover();
      await expect(page.getByRole("tooltip")).toBeVisible();
    },
  },
  "/menu": {
    open: async (page) => {
      await click("Actions")(page);
      await page.keyboard.press("ArrowDown");
    },
    "checks-and-radios": click("View"),
  },
  "/select": {
    open: async (page) => {
      await page.getByRole("combobox").first().click();
      await page.keyboard.press("ArrowDown");
    },
  },
  "/combobox": {
    open: async (page) => {
      await page.getByRole("combobox", { name: "Framework", exact: true }).click();
      await page.keyboard.press("ArrowDown");
    },
    empty: async (page) => {
      const box = page.getByRole("combobox", { name: "Framework", exact: true });
      await box.fill("zzzz");
      await expect(page.getByText("No framework found.")).toBeVisible();
    },
  },
  "/input": {},
  "/textarea": {},
  "/date-picker": {
    open: async (page) => {
      await page.getByRole("button", { name: /^Departure/ }).click();
      await expect(page.getByRole("grid", { name: "February 2028" })).toBeVisible();
    },
    range: async (page) => {
      await page.getByRole("button", { name: /^Stay/ }).click();
      await expect(page.getByRole("grid", { name: "February 2028" })).toBeVisible();
    },
  },
  "/toast": {
    open: async (page) => {
      await page.getByRole("button", { name: "Show error", exact: true }).click();
      await page.getByRole("button", { name: "With action", exact: true }).click();
      await expect(
        page.locator('[data-eris-id="default"] [data-part="root"][data-state="open"]'),
      ).toHaveCount(2);
    },
  },
};

const OUT = "test-results/theme";

for (const theme of ["dark", "light"] as const) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      if (theme === "light") {
        await page.addInitScript(() => {
          const apply = () => document.documentElement?.setAttribute("data-theme", "light");
          apply();
          document.addEventListener("DOMContentLoaded", apply);
        });
      }
    });

    for (const [path, states] of Object.entries(STATES)) {
      for (const [state, open] of Object.entries({ rest: async () => {}, ...states })) {
        test(`${path} ${state}`, async ({ page }) => {
          await page.goto(path);
          await open(page);
          // Chromium can retain finished transitions inside closed details elements.
          await expect
            .poll(() =>
              page.evaluate(
                () =>
                  document
                    .getAnimations()
                    .filter(
                      (animation) => animation.playState !== "finished" && animation.playState !== "idle",
                    ).length,
              ),
            )
            .toBe(0);
          if (theme === "light") {
            await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
          }
          if (process.env.SAVE_THEME_SCREENSHOTS === "1") {
            mkdirSync(`${OUT}/${theme}`, { recursive: true });
            const name = path === "/" ? "index" : path.slice(1);
            // A full-page capture scrolls, which closes tooltips, so open states keep the viewport.
            await page.screenshot({
              path: `${OUT}/${theme}/${name}-${state}.png`,
              fullPage: state === "rest",
            });
          }
          await expectNoSeriousViolations(page);
        });
      }
    }
  });
}
