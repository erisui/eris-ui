import { expect, test, type Page } from "@playwright/test";

/** Open the Food combobox with its input at a given height in the window. */
async function openFood(page: Page, top: number) {
  const input = page.getByRole("combobox", { name: "Food" });
  const root = page.locator('[data-eris="combobox"]').filter({ has: input });
  await expect(root).toHaveAttribute("data-ready", "");
  await input.evaluate(
    (el, y) => scrollBy({ top: el.getBoundingClientRect().top - y, behavior: "instant" }),
    top,
  );
  await input.click();
  await expect(page.getByRole("listbox", { name: "Food" })).toBeVisible();
  return root;
}

/** Scroll the page, let the browser paint it, then read where the list sits against its control. */
const scrollAndMeasure = (root: Awaited<ReturnType<typeof openFood>>, distance: number) =>
  root.evaluate(async (el, top) => {
    scrollBy({ top, behavior: "instant" });
    for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
    const control = el.querySelector('[data-part="control"]')!.getBoundingClientRect();
    const list = el.querySelector('[data-part="positioner"]')!.getBoundingClientRect();
    return {
      controlTop: Math.round(control.top),
      below: Math.round(list.top - control.bottom),
      above: Math.round(control.top - list.bottom),
      across: Math.round(list.left - control.left),
    };
  }, distance);

test.beforeEach(({ page }) => page.goto("/docs/components/combobox/"));

test("an open list scrolls with its input without waiting for JavaScript", async ({ page }) => {
  // The browser paints a fast scroll before the page hears about it. Hold back both ways the page
  // hears, scroll events and IntersectionObserver, so only the browser can move the list.
  await page.addInitScript(() => {
    window.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
  });
  await page.reload();
  const root = await openFood(page, 350);
  expect(await scrollAndMeasure(root, 0)).toMatchObject({ below: 6, across: 0 });

  await page.evaluate(() =>
    window.addEventListener("scroll", (event) => event.stopImmediatePropagation(), { capture: true }),
  );
  for (const distance of [120, -200]) {
    const before = await scrollAndMeasure(root, 0);
    const after = await scrollAndMeasure(root, distance);
    expect(after.controlTop).toBe(before.controlTop - distance);
    expect(after).toMatchObject({ below: 6, across: 0 });
  }
});

test("an open list still flips when scrolling leaves no room, and stays attached", async ({ page }) => {
  const root = await openFood(page, 350);
  expect(await scrollAndMeasure(root, 0)).toMatchObject({ below: 6, across: 0 });
  expect(await scrollAndMeasure(root, -250)).toMatchObject({ above: 6, across: 0 });
  expect(await scrollAndMeasure(root, 250)).toMatchObject({ below: 6, across: 0 });
});

test("an open list stays attached inside a transformed ancestor", async ({ page }) => {
  // A transformed ancestor, not the window, is what a fixed list is placed against.
  await page.addStyleTag({ content: "[data-demo-preview] { transform: translateX(0); }" });
  const root = await openFood(page, 350);
  expect(await scrollAndMeasure(root, 0)).toMatchObject({ below: 6, across: 0 });
  expect(await scrollAndMeasure(root, 120)).toMatchObject({ below: 6, across: 0 });
});
