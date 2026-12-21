import { expect, test } from "@playwright/test";
import { erisRoot } from "./helpers";

// Every fixed panel stays on its trigger: with a mouse the page cannot scroll under it,
// and on touch a finger landing outside closes it and frees the page. Select has its own tests.
const overlays = [
  { page: "/combobox", id: "framework" },
  { page: "/menu", id: "actions" },
  { page: "/popover", id: "basic" },
  { page: "/date-picker", id: "basic" },
];

for (const { page: path, id } of overlays) {
  test(`${path}: the page does not scroll while it is open, and a touch outside closes it`, async ({ page }) => {
    await page.goto(path);
    const root = erisRoot(page, id);
    await expect(root).toHaveAttribute("data-ready", "");
    const content = root.locator('[data-part="content"]').first();

    await root.locator('[data-part="trigger"]').first().click();
    await expect(content).toBeVisible();
    await expect(page.locator("body")).toHaveAttribute("data-scroll-lock", "");
    const scrollY = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, 300);
    expect(await page.evaluate(() => scrollY)).toBe(scrollY);
    await expect(content).toBeVisible();

    await page.evaluate(() =>
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" })),
    );
    await expect(content).toBeHidden();
    await expect(page.locator("body")).not.toHaveAttribute("data-scroll-lock");
  });
}
