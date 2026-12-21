import { expect, test } from "@playwright/test";
import { erisRoot, settled } from "./helpers";

// These panels are position: absolute, so the page carries them with their trigger in the same
// frame: nothing waits for a scroll event, so nothing lags behind. Select is fixed and has its own tests.
const overlays = [
  { page: "/combobox", id: "framework" },
  { page: "/menu", id: "actions" },
  { page: "/popover", id: "basic" },
  { page: "/date-picker", id: "basic" },
];

for (const { page: path, id } of overlays) {
  test(`${path}: the open panel moves with its trigger in the same frame the page scrolls`, async ({ page }) => {
    await page.goto(path);
    const root = erisRoot(page, id);
    await expect(root).toHaveAttribute("data-ready", "");
    await page.evaluate(() => (document.body.style.minHeight = "400vh"));
    await root.locator('[data-part="trigger"]').first().click();
    const content = root.locator('[data-part="content"]').first();
    await settled(content);

    const gaps = await root.evaluate((el) => {
      const trigger = el.querySelector('[data-part="trigger"]')!;
      const content = el.querySelector('[data-part="content"]')!;
      const gap = () => content.getBoundingClientRect().top - trigger.getBoundingClientRect().top;
      const before = gap();
      scrollBy(0, 150);
      return { before, after: gap(), scrolled: scrollY };
    });
    expect(gaps.scrolled).toBeGreaterThan(0);
    expect(gaps.after).toBeCloseTo(gaps.before, 0);
    await expect(content).toBeVisible();
    await expect(page.locator("body")).not.toHaveAttribute("data-scroll-lock");
  });
}
