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
    expect(second.left).toBeCloseTo(first.right - 1, 1);
  });

  test("Tab moves through every button, and the focused one sits above its neighbours", async ({ page }) => {
    await page.getByRole("button", { name: "Left" }).focus();
    await page.keyboard.press("Tab");
    const center = page.getByRole("button", { name: "Center" });
    await expect(center).toBeFocused();
    expect(await center.evaluate((el) => getComputedStyle(el).zIndex)).toBe("10");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Right" })).toBeFocused();
  });

  test("has no serious accessibility violations", async ({ page }) => {
    await expectNoSeriousViolations(page);
  });
});
