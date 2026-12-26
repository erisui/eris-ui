import { expect, test } from "@playwright/test";
import { expectNoSeriousViolations, leaveAndReturn } from "./helpers";

test.describe("Avatar", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/avatar");
  });

  test("uses initials by default and announces the full name only once", async ({ page }) => {
    await expect(page.locator("#sizes").getByRole("img")).toHaveText(["SR", "TW", "MP", "NL", "AK"]);
    await expect(page.getByRole("img", { name: "Élodie" })).toHaveText("É");
    await expect(page.getByRole("img", { name: "松本 玲" })).toHaveText("松玲");
    await expect(page.getByRole("img", { name: "Indira Roy" })).toHaveCount(0);
    await expect(page.getByText("IR", { exact: true })).toBeVisible();
  });

  test("sizes stay the same when switching to Blots", async ({ page }) => {
    for (const row of ["#sizes", "#blots"]) {
      const boxes = await page
        .locator(row)
        .getByRole("img")
        .evaluateAll((faces) => faces.map((el) => [el.clientWidth, el.clientHeight]));
      expect(boxes).toEqual([24, 32, 40, 48, 64].map((size) => [size, size]));
    }
  });

  test("shows a loaded photo and leaves the chosen fallback on failure, even after navigation", async ({
    page,
  }) => {
    const photo = page.getByRole("img", { name: "June Patel" }).locator("img");
    const initials = page.getByRole("img", { name: "Renée de León" });
    const blots = page.getByRole("img", { name: "Jay Khan" });
    const checkPhotos = async () => {
      await expect(photo).toBeVisible();
      await expect(photo).toHaveCSS("opacity", "1");
      await expect(initials).toHaveText("RL");
      await expect(initials.locator("img")).not.toBeVisible();
      await expect(blots.locator("svg")).toBeVisible();
      await expect(blots.locator("img")).not.toBeVisible();
    };
    await checkPhotos();
    await leaveAndReturn(page, "Avatar", "/avatar");
    await checkPhotos();
  });

  test("animates Blots on hover unless reduced motion is requested", async ({ page }) => {
    const face = page.locator("#blots").getByRole("img", { name: "Alex Kim" });
    const moving = () => face.evaluate((el) => el.getAnimations({ subtree: true }).length);
    await face.hover();
    await expect.poll(moving).toBeGreaterThan(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(moving).toBe(0);
  });

  test("has no serious accessibility violations", async ({ page }) => {
    await expectNoSeriousViolations(page);
  });
});
