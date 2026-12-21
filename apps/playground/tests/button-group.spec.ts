import { expect, test, type Locator } from "@playwright/test";
import { expectNoSeriousViolations } from "./helpers";

const radii = (button: Locator) =>
  button.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.borderTopLeftRadius, s.borderTopRightRadius] as const;
  });

test.describe("Button Group", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/button-group");
  });

  test("is a named group of buttons", async ({ page }) => {
    const group = page.getByRole("group", { name: "Text alignment" });
    await expect(group.getByRole("button")).toHaveText(["Left", "Center", "Right"]);
  });

  test("only the outer ends are round", async ({ page }) => {
    const buttons = page.locator("#basic > button");
    expect(await radii(buttons.nth(0))).toEqual(["9999px", "0px"]);
    expect(await radii(buttons.nth(1))).toEqual(["0px", "0px"]);
    expect(await radii(buttons.nth(2))).toEqual(["0px", "9999px"]);
  });

  test("a lone button stays a full pill", async ({ page }) => {
    expect(await radii(page.locator("#single > button"))).toEqual(["9999px", "9999px"]);
  });

  test("neighbouring borders overlap instead of doubling", async ({ page }) => {
    const [first, second] = await page
      .locator("#basic > button")
      .evaluateAll((els) => els.slice(0, 2).map((el) => el.getBoundingClientRect()));
    // The 1 is the buttons' border width.
    expect(second.left).toBeCloseTo(first.right - 1, 1);
  });

  test("Tab moves through every button", async ({ page }) => {
    await page.getByRole("button", { name: "Left" }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Center" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Right" })).toBeFocused();
  });

  test("the focused button sits above its neighbours, so its focus ring is not covered", async ({ page }) => {
    await page.getByRole("button", { name: "Left" }).focus();
    await page.keyboard.press("Tab");
    const z = await page
      .locator("#basic > button")
      .evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).zIndex) || 0));
    expect(z[1]).toBeGreaterThan(Math.max(z[0], z[2]));
  });

  test("a menu trigger ends a split button and still opens its menu", async ({ page }) => {
    const share = page.locator("#split > button");
    const trigger = page.getByRole("button", { name: "More share options" });
    expect(await radii(share)).toEqual(["9999px", "0px"]);
    expect(await radii(trigger)).toEqual(["0px", "9999px"]);
    const [left, right] = await Promise.all([share.boundingBox(), trigger.boundingBox()]);
    expect(right!.x).toBeCloseTo(left!.x + left!.width - 1, 1);

    await trigger.click();
    await expect(page.getByRole("menuitem", { name: "Copy link" })).toBeVisible();
  });

  test("vertical: stacked, the same width, round only at the top and bottom", async ({ page }) => {
    const buttons = page.locator("#vertical > button");
    const corners = (i: number) =>
      buttons.nth(i).evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.borderTopLeftRadius, s.borderBottomLeftRadius];
      });
    expect(await corners(0)).toEqual(["16px", "0px"]);
    expect(await corners(1)).toEqual(["0px", "0px"]);
    expect(await corners(2)).toEqual(["0px", "16px"]);

    const boxes = await buttons.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
    expect(boxes[1].top).toBeCloseTo(boxes[0].bottom - 1, 1);
    expect(new Set(boxes.map((b) => b.width)).size).toBe(1);
  });

  test("has no serious accessibility violations", async ({ page }) => {
    await expectNoSeriousViolations(page);
  });
});
