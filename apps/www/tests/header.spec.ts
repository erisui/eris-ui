import { expect, test } from "@playwright/test";

test.describe("phone menu", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("covers the page, closes with Escape and navigates", async ({ page }) => {
    await page.goto("/");
    const toggle = page.locator(".header-menu summary");
    const menu = page.getByRole("navigation", { name: "Main menu" });

    await toggle.click();
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.width).toBe(390);
    expect(Math.round(box.y + box.height)).toBe(844);
    await page.mouse.move(195, 500);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBe(0);

    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(toggle).toBeFocused();

    await toggle.click();
    await menu.getByRole("link", { name: "Components" }).click();
    await expect(page).toHaveURL(/\/docs\/components\/$/);
    await expect(menu).toBeHidden();
  });
});

test("the header lines up with the content on every kind of page", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  for (const path of ["/", "/docs/components/dialog/", "/docs/components/"]) {
    await page.goto(path);
    const bar = (await page.locator(".header-bar").boundingBox())!;
    const footer = (await page.locator("footer > div").boundingBox())!;
    expect([bar.x, bar.width], path).toEqual([footer.x, footer.width]);
  }
});

test("the bar behind the header only shows after scrolling", async ({ page }) => {
  await page.goto("/");
  const opacity = () =>
    page.locator(".site-header").evaluate((header) => Number(getComputedStyle(header, "::before").opacity));
  await expect.poll(opacity).toBe(0);
  await page.evaluate(() => scrollTo(0, 400));
  await expect.poll(opacity).toBe(1);
});
