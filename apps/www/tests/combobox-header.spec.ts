import { expect, test, type Locator, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // At this width the demo popups open right below the header's search button once scrolled up.
  await page.setViewportSize({ width: 768, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

/** Scroll until the popup's top edge sits inside the sticky header, then return the centre of their overlap. */
async function scrollUnder(page: Page, popup: Locator, target: Locator) {
  const header = (await page.getByRole("banner").boundingBox())!;
  const middle = header.y + header.height / 2;
  await expect
    .poll(async () => {
      const top = (await popup.boundingBox())!.y;
      await page.evaluate((by) => scrollBy({ top: by, behavior: "instant" }), top - middle);
      return Math.abs(top - middle);
    })
    .toBeLessThan(2);
  const a = (await popup.boundingBox())!;
  const b = (await target.boundingBox())!;
  const left = Math.max(a.x, b.x);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const top = Math.max(a.y, b.y);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  expect(right).toBeGreaterThan(left);
  expect(bottom).toBeGreaterThan(top);
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

test("an open combobox scrolls under the header, which stays clickable", async ({ page }) => {
  await page.goto("/docs/components/combobox/");
  await page.getByRole("combobox", { name: "Food" }).click();
  const panel = page.getByRole("listbox", { name: "Food" });
  await expect(panel).toBeVisible();
  const search = page.getByRole("button", { name: "Search docs" });
  const point = await scrollUnder(page, panel, search);
  await page.mouse.click(point.x, point.y);
  await expect(page.getByRole("dialog", { name: "Search docs" })).toBeVisible();
});

test("the first option stays reachable above the input on short screens", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 375 });
  await page.goto("/docs/components/combobox/");
  const input = page.getByRole("combobox", { name: "Food" });
  await input.evaluate((el) => scrollBy({ top: el.getBoundingClientRect().top - 280, behavior: "instant" }));
  await input.click();
  const panel = page.getByRole("listbox", { name: "Food" });
  await expect(panel).toHaveAttribute("data-placement", /^top/);
  const header = (await page.getByRole("banner").boundingBox())!;
  await expect
    .poll(async () => (await panel.boundingBox())!.y)
    .toBeGreaterThanOrEqual(header.y + header.height);
  await panel.getByRole("option", { name: "Apple" }).click();
  await expect(input).toHaveValue("Apple");
});

/** True when `container` holds the element painted on top at that point. */
async function paintsAt(page: Page, container: Locator, { x, y }: { x: number; y: number }) {
  // An open dialog turns off pointer events on the body, which hides the page behind it from hit testing.
  await page.addStyleTag({ content: "body { pointer-events: auto !important }" });
  return container.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x!, y!)), [x, y]);
}

test("the ⌘K search dialog paints over an open combobox", async ({ page }) => {
  await page.goto("/docs/components/combobox/");
  await page.getByRole("combobox", { name: "Food" }).click();
  const panel = page.getByRole("listbox", { name: "Food" });
  await expect(panel).toBeVisible();
  const point = await scrollUnder(page, panel, page.getByRole("button", { name: "Search docs" }));
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByRole("dialog", { name: "Search docs" });
  await expect(search).toBeVisible();

  const dialog = (await search.boundingBox())!;
  expect(await paintsAt(page, search, { x: point.x, y: dialog.y + 20 })).toBe(true);
});

test("a demo dialog still covers the header", async ({ page }) => {
  await page.goto("/docs/components/dialog/");
  const header = page.locator(".site-header");
  const box = (await header.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  expect(await paintsAt(page, header, point)).toBe(true);

  await page.getByRole("button", { name: "Create project", exact: true }).first().click();
  await expect(page.getByRole("dialog", { name: "Create project" })).toBeVisible();
  expect(await paintsAt(page, header, point)).toBe(false);
});
