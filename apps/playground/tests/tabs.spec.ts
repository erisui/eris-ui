import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const group = (page: Page, id: string) => page.locator(`[data-eris-id="${id}"]`);
const tab = (page: Page, id: string, name: string) => group(page, id).getByRole("tab", { name, exact: true });

/** Whether a tab and the 4px its focus ring takes (2px ring, 2px gap) are inside the list's scrollport. */
const ringInside = (target: Locator) =>
  target.evaluate((el) => {
    const list = el.closest('[role="tablist"]')!;
    const port = list.getBoundingClientRect();
    const left = port.left + list.clientLeft;
    const box = el.getBoundingClientRect();
    return box.left - 4 >= left - 0.5 && box.right + 4 <= left + list.clientWidth + 0.5;
  });

test.describe("Tabs", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/tabs");
  });

  test("wires tabs to panels with the right roles", async ({ page }) => {
    const account = tab(page, "settings", "Account");
    await expect(account).toHaveAttribute("aria-selected", "true");
    const panelId = await account.getAttribute("aria-controls");
    const panel = page.locator(`[id="${panelId}"]`);
    await expect(panel).toHaveRole("tabpanel");
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAccessibleName("Account");
    await expect(group(page, "settings").getByRole("tabpanel")).toHaveCount(1);
  });

  test("arrow keys select the next tab and skip disabled ones", async ({ page }) => {
    await tab(page, "settings", "Account").click();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "settings", "Password")).toBeFocused();
    await expect(tab(page, "settings", "Password")).toHaveAttribute("aria-selected", "true");
    await expect(group(page, "settings").getByText("Change your password.")).toBeVisible();

    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "settings", "Notifications")).toBeFocused();
    await expect(tab(page, "settings", "Billing")).toHaveAttribute("aria-selected", "false");
  });

  test("Home, End and looping", async ({ page }) => {
    await tab(page, "settings", "Account").click();
    await page.keyboard.press("End");
    await expect(tab(page, "settings", "Notifications")).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "settings", "Account")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(tab(page, "settings", "Notifications")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(tab(page, "settings", "Account")).toBeFocused();
  });

  test("Tab key moves from the selected tab into its panel", async ({ page }) => {
    await tab(page, "settings", "Account").click();
    await page.keyboard.press("Tab");
    await expect(group(page, "settings").getByRole("tabpanel")).toBeFocused();
  });

  test("manual activation waits for Enter, and defaultValue is respected", async ({ page }) => {
    await expect(tab(page, "code", "pnpm")).toHaveAttribute("aria-selected", "true");
    await tab(page, "code", "pnpm").focus();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "code", "bun")).toBeFocused();
    await expect(tab(page, "code", "bun")).toHaveAttribute("aria-selected", "false");
    await page.keyboard.press("Enter");
    await expect(tab(page, "code", "bun")).toHaveAttribute("aria-selected", "true");
    await expect(group(page, "code").getByText("bunx eris-ui add tabs")).toBeVisible();
  });

  test("vertical tabs use up and down arrows", async ({ page }) => {
    await expect(group(page, "vertical").getByRole("tablist")).toHaveAttribute(
      "aria-orientation",
      "vertical",
    );
    await tab(page, "vertical", "General").click();
    await page.keyboard.press("ArrowDown");
    await expect(tab(page, "vertical", "Members")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowUp");
    await expect(tab(page, "vertical", "General")).toHaveAttribute("aria-selected", "true");
  });

  test("the indicator moves under the selected tab", async ({ page }) => {
    const indicator = group(page, "settings").locator('[data-part="indicator"]');
    const box = async () => (await indicator.boundingBox())!;
    const before = await box();
    const target = (await tab(page, "settings", "Password").boundingBox())!;
    await tab(page, "settings", "Password").click();
    await expect
      .poll(async () => {
        const cur = await box();
        return Math.abs(cur.x - target.x) < 2 && Math.abs(cur.width - target.width) < 2;
      })
      .toBe(true);
    const after = await box();
    expect(after.x).toBeGreaterThan(before.x);
  });

  test("tabs that do not fit scroll inside the list, not the page", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    const list = group(page, "many").getByRole("tablist");
    const sizes = await list.evaluate((el) => ({
      list: el.getBoundingClientRect().right,
      scroll: el.scrollWidth - el.clientWidth,
      page: document.documentElement.scrollWidth - window.innerWidth,
    }));
    expect(sizes.page).toBeLessThanOrEqual(0);
    expect(sizes.list).toBeLessThanOrEqual(375);
    expect(sizes.scroll).toBeGreaterThan(0);

    // Each arrow press keeps the focused tab, ring and all, inside the list.
    await tab(page, "many", "January").click();
    for (const month of ["February", "March", "April", "May", "June", "July", "August"]) {
      await page.keyboard.press("ArrowRight");
      await expect(tab(page, "many", month)).toBeFocused();
      expect(await ringInside(tab(page, "many", month)), month).toBe(true);
    }
    const august = tab(page, "many", "August");
    await expect(august).toHaveAttribute("aria-selected", "true");
    const indicator = group(page, "many").locator('[data-part="indicator"]');
    await expect
      .poll(async () => Math.abs((await indicator.boundingBox())!.x - (await august.boundingBox())!.x))
      .toBeLessThan(2);
  });

  test("an overflowing list beside a sidebar shows its selected tab on load", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/tabs");
    await expect(group(page, "many-late")).toHaveAttribute("data-ready", "");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    const august = tab(page, "many-late", "August");
    await expect(august).toHaveAttribute("aria-selected", "true");
    expect(await ringInside(august)).toBe(true);
  });

  test("a list hidden on load shows the start of its selected tab when it opens", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/tabs");
    await expect(group(page, "hidden-late")).toHaveAttribute("data-ready", "");
    await page.getByText("Show reports").click();
    const august = group(page, "hidden-late").getByRole("tab", { name: /^August/ });
    await expect(august).toHaveAttribute("aria-selected", "true");
    await expect
      .poll(() =>
        august.evaluate((el) => {
          const list = el.closest('[role="tablist"]')!;
          return Math.abs(
            el.getBoundingClientRect().left - 4 - (list.getBoundingClientRect().left + list.clientLeft),
          );
        }),
      )
      .toBeLessThan(1);
  });

  test("a tab focused as a hidden list opens stays in view", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/tabs");
    await expect(group(page, "hidden-late")).toHaveAttribute("data-ready", "");
    await group(page, "hidden-late").evaluate((root) => {
      root.closest("details")!.open = true;
      root.querySelector<HTMLElement>('[data-value="january"]')!.focus();
    });
    const january = tab(page, "hidden-late", "January");
    await expect(january).toBeFocused();
    await group(page, "hidden-late").evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    expect(await ringInside(january)).toBe(true);
  });

  test("still works after a view transition", async ({ page }) => {
    await page.getByRole("link", { name: "Second page" }).click();
    await expect(page).toHaveURL(/\/second/);
    await page.getByRole("link", { name: "Tabs", exact: true }).click();
    await expect(page).toHaveURL(/\/tabs/);
    await tab(page, "settings", "Account").click();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "settings", "Password")).toHaveAttribute("aria-selected", "true");
  });

  test("a Dialog inside a tab panel keeps its own parts", async ({ page }) => {
    const nested = group(page, "nested");
    await expect(nested.getByRole("tab")).toHaveCount(2);
    const open = page.getByRole("button", { name: "Open nested dialog" });
    await expect(open).not.toHaveAttribute("role", "tab");
    await open.click();
    await expect(page.getByRole("dialog", { name: "Nested dialog" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
    await tab(page, "nested", "One").click();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "nested", "Two")).toHaveAttribute("aria-selected", "true");
  });

  test("has no serious accessibility violations", async ({ page }) => {
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious, JSON.stringify(serious.map((v) => v.id))).toEqual([]);
  });
});

test.describe("Tabs SSR before scripts mount", () => {
  test.use({ javaScriptEnabled: false });

  test("shows the default panel, avoids flashing panel 1, and scopes the rule to direct children", async ({
    page,
  }) => {
    await page.goto("/tabs");

    // Without defaultValue, only the first panel is visible.
    const settingsPanels = group(page, "settings").locator(':scope > [data-part="content"]');
    await expect(settingsPanels.nth(0)).toBeVisible();
    await expect(settingsPanels.nth(1)).toBeHidden();

    // With defaultValue and defaultOpen, only the non-first default panel is visible.
    const codePanels = group(page, "code").locator(':scope > [data-part="content"]');
    await expect(codePanels.nth(0)).toBeHidden();
    await expect(codePanels.nth(1)).toBeVisible();
    await expect(codePanels.nth(2)).toBeHidden();

    // With defaultValue and no defaultOpen, panel 1 does not flash before JS mounts.
    const latePanels = group(page, "many-late").locator(':scope > [data-part="content"]');
    await expect(latePanels.nth(0)).toBeHidden();

    // Nested [data-part="content"] elements are not matched by the outer unready tabs rule.
    const nestedDisplay = await group(page, "nested")
      .locator('[data-eris="dialog"] [data-part="content"]')
      .evaluate((el) => {
        const probe = el.cloneNode(false) as HTMLElement;
        probe.hidden = false;
        el.after(probe);
        const display = getComputedStyle(probe).display;
        probe.remove();
        return display;
      });
    expect(nestedDisplay).not.toBe("none");
  });
});
