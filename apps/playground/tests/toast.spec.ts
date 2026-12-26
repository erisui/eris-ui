import { expect, test, type Locator, type Page } from "@playwright/test";
import { erisRoot, expectNoSeriousViolations, leaveAndReturn } from "./helpers";

const POSITIONS = [
  { id: "top-left", v: "top", h: "left" },
  { id: "top-center", v: "top", h: "center" },
  { id: "top-right", v: "top", h: "right" },
  { id: "bottom-left", v: "bottom", h: "left" },
  { id: "bottom-center", v: "bottom", h: "center" },
  { id: "bottom-right", v: "bottom", h: "right" },
] as const;

type Position = (typeof POSITIONS)[number];

/** Asserts the frontmost toast sits against the viewport edges for `position` once it settles. */
async function expectToastAt(page: Page, item: Locator, { id, v, h }: Position) {
  const viewport = page.viewportSize()!;
  // Wait until the entrance translate has settled at 0 before measuring viewport position.
  await expect
    .poll(async () => item.evaluate((el) => getComputedStyle(el).translate))
    .toMatch(/^(none|0px( 0px)?)$/);

  const box = await item.boundingBox();
  expect(box, `bounding box for ${id}`).not.toBeNull();

  if (v === "top") {
    expect(box!.y).toBeLessThan(80);
  } else {
    expect(box!.y + box!.height).toBeGreaterThan(viewport.height - 80);
  }

  if (h === "left") {
    expect(box!.x).toBeLessThan(80);
  } else if (h === "right") {
    expect(box!.x + box!.width).toBeGreaterThan(viewport.width - 80);
  } else {
    const centerX = box!.x + box!.width / 2;
    expect(Math.abs(centerX - viewport.width / 2)).toBeLessThan(12);
  }
}

/** The viewport corner or edge each toast's center sits in, e.g. "top-left". */
const openPlacements = (toasts: Locator) =>
  toasts.evaluateAll((els) =>
    els.map((el) => {
      const rect = el.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      const v = y < innerHeight / 2 ? "top" : "bottom";
      const h = x < innerWidth / 3 ? "left" : x > (innerWidth * 2) / 3 ? "right" : "center";
      return `${v}-${h}`;
    }),
  );

const defaultRegion = (page: Parameters<typeof erisRoot>[0]) =>
  erisRoot(page, "default").getByRole("region", { name: "Notifications (Alt+T)" });

const overlapRegion = (page: Parameters<typeof erisRoot>[0]) =>
  erisRoot(page, "overlap").getByRole("region", { name: "Stacked notifications (Alt+O)" });

test.describe("Toast", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/toast");
  });

  test("renders live region and announces toast roles, title and description", async ({ page }) => {
    const region = defaultRegion(page);
    await expect(region).toHaveAttribute("aria-live", "polite");
    await expect(region).toHaveAttribute("aria-relevant", "additions text");

    await page.getByRole("button", { name: "Show success" }).click();

    const item = region.locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);
    await expect(item).toHaveAttribute("role", "status");
    await expect(item).toHaveAttribute("aria-atomic", "true");
    await expect(item).toContainText("Changes saved");
    await expect(item).toContainText("Your site is live on erisui.dev.");
    await expect(item.getByRole("button", { name: "Dismiss notification" })).toBeVisible();
  });

  test("Alt+T from inside #text-input focuses newest toast without typing and Escape returns focus", async ({
    page,
  }) => {
    const info = page.getByRole("button", { name: "Show info" });
    await info.click();
    await info.click();

    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(openToasts).toHaveCount(2);

    const input = page.locator("#text-input");
    await input.click();
    await input.fill("draft note");
    await expect(input).toBeFocused();

    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();
    await expect(openToasts.nth(0)).toContainText("Update available #2");
    await expect(input).toHaveValue("draft note");

    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(1);
    await expect(openToasts.nth(0)).toBeFocused();
    await expect(openToasts.nth(0)).toContainText("Update available #1");

    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("draft note");
  });

  test("Alt+T does not steal focus when no toasts are open", async ({ page }) => {
    const region = defaultRegion(page);
    await expect(region).not.toHaveAttribute("tabindex");

    const outside = page.locator("#btn-outside");
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(outside).toBeFocused();

    const input = page.locator("#text-input");
    await input.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(input).toBeFocused();
  });

  test("Tab and Shift+Tab navigate toast controls and Shift+Tab before first toast returns to origin", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Show info" }).click();
    await page.getByRole("button", { name: "With action" }).click();

    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(openToasts).toHaveCount(2);

    const newest = openToasts.nth(0);
    const older = openToasts.nth(1);
    const newestAction = newest.getByRole("button", { name: "Undo" });
    const newestClose = newest.getByRole("button", { name: "Dismiss notification" });
    const olderClose = older.getByRole("button", { name: "Dismiss notification" });

    const outside = page.locator("#btn-outside");
    await outside.focus();

    // Enter via Alt+T -> newest root, then Tab forward through every control.
    await page.keyboard.press("Alt+KeyT");
    await expect(newest).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(newestAction).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(newestClose).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(older).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(olderClose).toBeFocused();

    // Shift+Tab back through every control to the newest toast root.
    await page.keyboard.press("Shift+Tab");
    await expect(older).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await expect(newestClose).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await expect(newestAction).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await expect(newest).toBeFocused();

    // Shift+Tab before the first toast after Alt+T restores origin focus.
    await page.keyboard.press("Shift+Tab");
    await expect(outside).toBeFocused();
  });

  test("Tab past the last toast after Alt+T returns active focus to origin", async ({ page }) => {
    await page.getByRole("button", { name: "Show info" }).click();
    await page.getByRole("button", { name: "With action" }).click();

    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(openToasts).toHaveCount(2);

    const newest = openToasts.nth(0);
    const olderClose = openToasts.nth(1).getByRole("button", { name: "Dismiss notification" });
    const outside = page.locator("#btn-outside");
    await outside.focus();

    await page.keyboard.press("Alt+KeyT");
    await expect(newest).toBeFocused();

    await page.keyboard.press("Tab"); // newest action
    await page.keyboard.press("Tab"); // newest close
    await page.keyboard.press("Tab"); // older root
    await page.keyboard.press("Tab"); // older close
    await expect(olderClose).toBeFocused();

    // Tabbing past the last toast when Toaster is last in DOM should still return active focus.
    await page.keyboard.press("Tab");
    await expect(outside).toBeFocused();
  });

  test("natural Tab into a toast and Tab out does not trap focus (WCAG 2.1.2)", async ({ page }) => {
    await page.getByRole("button", { name: "Show info" }).click();

    const region = defaultRegion(page);
    const item = region.locator('[data-part="root"][data-state="open"]');
    const closeBtn = item.getByRole("button", { name: "Dismiss notification" });
    await expect(item).toHaveCount(1);

    // "Open popover" is the last focusable page control before the default Toaster.
    const lastPageBtn = page.getByRole("button", { name: "Open popover" });
    await lastPageBtn.focus();

    await page.keyboard.press("Tab");
    await expect(item).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(closeBtn).toBeFocused();

    // Tabbing past the toast must NOT yank focus back to "Open popover" or back into the toast.
    await page.keyboard.press("Tab");
    await expect(lastPageBtn).not.toBeFocused();
    const focusedInsideRegion = await region.evaluate((el) => el.contains(document.activeElement));
    expect(focusedInsideRegion).toBe(false);

    // With another focusable region after default Toaster, natural Tab flows forward without yanking back.
    await page.locator("#btn-overlap").click();
    const overlapToast = overlapRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(overlapToast).toHaveCount(1);

    await lastPageBtn.focus();
    await page.keyboard.press("Tab");
    await expect(item).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(closeBtn).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(overlapToast).toBeFocused();

    // Shift+Tab out from natural entry returns cleanly to the preceding control, then continues backwards.
    await lastPageBtn.focus();
    await page.keyboard.press("Tab");
    await expect(item).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await expect(lastPageBtn).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: "Open dialog" })).toBeFocused();
  });

  test("clicking #btn-outside while keyboard-focused in a toast leaves focus on #btn-outside", async ({
    page,
  }) => {
    const now = new Date();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now);
    await page.getByRole("button", { name: "Show info" }).click();

    const item = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);

    const input = page.locator("#text-input");
    await input.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(item).toBeFocused();

    const outside = page.locator("#btn-outside");
    await outside.click();
    await expect(outside).toBeFocused();

    // Advance past microtasks / blur queue to confirm focus is not yanked back to #text-input.
    await page.clock.runFor(100);
    await expect(outside).toBeFocused();

    // Re-entering with Alt+T now treats #btn-outside as the new origin.
    await page.clock.resume();
    await page.keyboard.press("Alt+KeyT");
    await expect(item).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(item).toHaveCount(0);
    await expect(outside).toBeFocused();
  });

  test("Enter and Space on the Action button run callback, dismiss, and move focus to next toast or origin", async ({
    page,
  }) => {
    const region = defaultRegion(page);
    const openToasts = region.locator('[data-part="root"][data-state="open"]');
    const log = page.locator("#action-log");
    const outside = page.locator("#btn-outside");

    // Enter on Action button with 2 toasts open: runs callback, dismisses newest, focuses next toast.
    await page.getByRole("button", { name: "Show info" }).click();
    await page.getByRole("button", { name: "With action" }).click();
    await expect(openToasts).toHaveCount(2);

    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();

    await page.keyboard.press("Tab");
    const undo = openToasts.nth(0).getByRole("button", { name: "Undo" });
    await expect(undo).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(log).toHaveText("Undo clicked");
    await expect(openToasts).toHaveCount(1);
    await expect(openToasts.nth(0)).toBeFocused();
    await expect(openToasts.nth(0)).toContainText("Update available #1");

    // Dismiss the remaining info toast cleanly.
    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);
    await expect(outside).toBeFocused();

    // Space on Action button with 1 toast open: runs callback, dismisses, returns focus to origin.
    await page.evaluate(() => {
      const el = document.getElementById("action-log");
      if (el) el.textContent = "Reset";
    });
    await page.getByRole("button", { name: "With action" }).click();
    await expect(openToasts).toHaveCount(1);

    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await page.keyboard.press("Tab");
    await expect(openToasts.nth(0).getByRole("button", { name: "Undo" })).toBeFocused();

    await page.keyboard.press("Space");
    await expect(log).toHaveText("Undo clicked");
    await expect(openToasts).toHaveCount(0);
    await expect(outside).toBeFocused();
  });

  test("Enter and Space on the Close button dismiss toast and move focus to next toast or origin", async ({
    page,
  }) => {
    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    const info = page.getByRole("button", { name: "Show info" });
    const outside = page.locator("#btn-outside");

    // Enter on Close button moves focus to next toast; Space on last toast restores origin.
    await info.click();
    await info.click();
    await expect(openToasts).toHaveCount(2);

    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(openToasts.nth(0).getByRole("button", { name: "Dismiss notification" })).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(openToasts).toHaveCount(1);
    await expect(openToasts.nth(0)).toBeFocused();
    await expect(openToasts.nth(0)).toContainText("Update available #1");

    await page.keyboard.press("Tab");
    await expect(openToasts.nth(0).getByRole("button", { name: "Dismiss notification" })).toBeFocused();
    await page.keyboard.press("Space");

    await expect(openToasts).toHaveCount(0);
    await expect(outside).toBeFocused();

    // Also verify Space moving to next toast and Enter restoring origin.
    await info.click();
    await info.click();
    await expect(openToasts).toHaveCount(2);

    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");

    await expect(openToasts).toHaveCount(1);
    await expect(openToasts.nth(0)).toBeFocused();

    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");

    await expect(openToasts).toHaveCount(0);
    await expect(outside).toBeFocused();
  });

  test("Escape dismisses from toast root, action button, close button, and non-closable toast", async ({
    page,
  }) => {
    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    const outside = page.locator("#btn-outside");
    const log = page.locator("#action-log");

    // 1. Escape on toast root.
    await page.getByRole("button", { name: "Show info" }).click();
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);
    await expect(outside).toBeFocused();

    // 2. Escape on Action button dismisses without invoking action callback.
    await page.getByRole("button", { name: "With action" }).click();
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await page.keyboard.press("Tab");
    await expect(openToasts.nth(0).getByRole("button", { name: "Undo" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);
    await expect(log).toHaveText("No action yet");
    await expect(outside).toBeFocused();

    // 3. Escape on Close button.
    await page.getByRole("button", { name: "Show success" }).click();
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await page.keyboard.press("Tab");
    await expect(openToasts.nth(0).getByRole("button", { name: "Dismiss notification" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);
    await expect(outside).toBeFocused();

    // 4. Escape on a non-closable toast (closable: false has no close button but still dismisses on Escape).
    await page.getByRole("button", { name: "Non-closable" }).click();
    await expect(openToasts).toHaveCount(1);
    await expect(openToasts.nth(0).locator('[data-part="close-trigger"]')).toHaveCount(0);
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);
    await expect(outside).toBeFocused();
  });

  test("dismissing multiple toasts with Escape steps through them then returns focus", async ({ page }) => {
    const info = page.getByRole("button", { name: "Show info" });
    await info.click();
    await info.click();

    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(openToasts).toHaveCount(2);

    const outside = page.locator("#btn-outside");
    await outside.focus();

    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();
    await expect(openToasts.nth(0)).toContainText("Update available #2");

    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(1);
    await expect(openToasts.nth(0)).toBeFocused();
    await expect(openToasts.nth(0)).toContainText("Update available #1");

    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);
    await expect(outside).toBeFocused();
  });

  test("dismissing last toast when origin was removed focuses <main> and removes tabindex on blur", async ({
    page,
  }) => {
    const vanish = page.locator("#btn-vanish");
    await vanish.focus();
    await vanish.press("Enter");

    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(openToasts).toHaveCount(1);

    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();
    await expect(vanish).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);

    const main = page.locator("main");
    await expect(main).toBeFocused();
    await expect(main).toHaveAttribute("tabindex", "-1");

    const activeTag = await page.evaluate(() => document.activeElement?.tagName);
    expect(activeTag).toBe("MAIN");

    await page.locator("#btn-outside").focus();
    await expect(main).not.toHaveAttribute("tabindex");
  });

  test("dismissing last toast when origin was disabled focuses <main> and removes tabindex on blur", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Show info" }).click();
    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(openToasts).toHaveCount(1);

    const outside = page.locator("#btn-outside");
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();

    await outside.evaluate((el) => {
      (el as HTMLButtonElement).disabled = true;
    });

    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);

    const main = page.locator("main");
    await expect(main).toBeFocused();
    await expect(main).toHaveAttribute("tabindex", "-1");

    await page.locator("#text-input").focus();
    await expect(main).not.toHaveAttribute("tabindex");
  });

  test("dismissing last toast when origin was hidden focuses <main> and removes tabindex on blur", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Show info" }).click();
    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(openToasts).toHaveCount(1);

    const outside = page.locator("#btn-outside");
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();

    await outside.evaluate((el) => {
      (el as HTMLElement).hidden = true;
    });

    // Dismiss via Close button with Enter to also exercise the click-capture guard.
    await page.keyboard.press("Tab");
    await expect(openToasts.nth(0).getByRole("button", { name: "Dismiss notification" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(openToasts).toHaveCount(0);

    const main = page.locator("main");
    await expect(main).toBeFocused();
    await expect(main).toHaveAttribute("tabindex", "-1");

    await page.locator("#text-input").focus();
    await expect(main).not.toHaveAttribute("tabindex");
  });

  test("default toaster overlaps by default, expands on Alt+T, and collapses when focus leaves", async ({
    page,
  }) => {
    const info = page.getByRole("button", { name: "Show info" });
    await info.click();
    await info.click();

    const toasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(toasts).toHaveCount(2);

    // Starts overlapped by default to save viewport space.
    await expect(toasts.nth(0)).toHaveAttribute("data-overlap", "");
    await expect(toasts.nth(0)).not.toHaveAttribute("data-stack");
    await expect(toasts.nth(1)).toHaveAttribute("data-overlap", "");
    await expect(toasts.nth(1)).not.toHaveAttribute("data-stack");

    // Focus with Alt+T expands to stack.
    const outside = page.locator("#btn-outside");
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");

    await expect(toasts.nth(0)).toBeFocused();
    await expect(toasts.nth(0)).toContainText("Update available #2");
    await expect(toasts.nth(0)).toHaveAttribute("data-stack", "");
    await expect(toasts.nth(0)).not.toHaveAttribute("data-overlap");
    await expect(toasts.nth(1)).toHaveAttribute("data-stack", "");
    await expect(toasts.nth(1)).not.toHaveAttribute("data-overlap");

    // Leaving focus via Shift+Tab restores origin and collapses back to overlap.
    await page.keyboard.press("Shift+Tab");
    await expect(outside).toBeFocused();
    await expect(toasts.nth(0)).toHaveAttribute("data-overlap", "");
    await expect(toasts.nth(0)).not.toHaveAttribute("data-stack");
    await expect(toasts.nth(1)).toHaveAttribute("data-overlap", "");
    await expect(toasts.nth(1)).not.toHaveAttribute("data-stack");

    // Re-expand with Alt+T, then click #btn-outside -> collapses back and keeps focus on #btn-outside.
    await page.locator("#text-input").focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(toasts.nth(0)).toBeFocused();
    await expect(toasts.nth(0)).toHaveAttribute("data-stack", "");

    await outside.click();
    await expect(outside).toBeFocused();
    await expect(toasts.nth(0)).toHaveAttribute("data-overlap", "");
    await expect(toasts.nth(0)).not.toHaveAttribute("data-stack");
  });

  test("visibleToasts caps both collapsed and expanded views to 3 and drops hidden toasts in as newer ones close", async ({
    page,
  }) => {
    // Secondary toaster uses overlap={false}: firing 4 toasts shows 3 stacked and keeps #1 waiting.
    const addExpanded = page.locator("#btn-overlap");
    await addExpanded.click();
    await addExpanded.click();
    await addExpanded.click();
    await addExpanded.click();

    const expanded = overlapRegion(page).locator('[data-part="root"][data-state="open"]');
    const visibleExpanded = overlapRegion(page).locator(
      '[data-part="root"][data-state="open"]:not([data-overflow])',
    );
    await expect(expanded).toHaveCount(4);
    await expect(visibleExpanded).toHaveCount(3);
    await expect(visibleExpanded.nth(0)).toHaveAttribute("data-stack", "");
    await expect(expanded.nth(3)).toHaveAttribute("data-overflow", "");
    await expect(expanded.nth(3)).toHaveJSProperty("inert", true);

    // Dismissing the newest expanded toast drops #1 into the 3 visible slots.
    await visibleExpanded.nth(0).getByRole("button", { name: "Dismiss notification" }).click();
    await expect(expanded).toHaveCount(3);
    await expect(visibleExpanded).toHaveCount(3);
    await expect(visibleExpanded.nth(2)).toContainText("Stacked notice #1");

    // Default toaster has visibleToasts=3: firing 4 toasts shows 3 and keeps #1 waiting.
    const info = page.getByRole("button", { name: "Show info" });
    await info.click();
    await info.click();
    await info.click();
    await info.click();

    const openDefault = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    const visibleDefault = defaultRegion(page).locator(
      '[data-part="root"][data-state="open"]:not([data-overflow])',
    );
    await expect(openDefault).toHaveCount(4);
    await expect(visibleDefault).toHaveCount(3);
    await expect(visibleDefault.nth(0)).toContainText("Update available #4");
    await expect(visibleDefault.nth(1)).toContainText("Update available #3");
    await expect(visibleDefault.nth(2)).toContainText("Update available #2");

    const waiting = openDefault.filter({ hasText: "Update available #1" });
    await expect(waiting).toHaveCount(1);
    await expect(waiting).toHaveAttribute("data-overflow", "");
    await expect(waiting).toHaveJSProperty("inert", true);
    await expect.poll(() => waiting.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    await expect.poll(() => waiting.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(0);

    // Expanding via Alt+T still shows 3 cards; #1 stays hidden until a visible toast closes.
    const outside = page.locator("#btn-outside");
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(visibleDefault.nth(0)).toHaveAttribute("data-stack", "");
    await expect(visibleDefault).toHaveCount(3);
    await expect(waiting).toHaveAttribute("data-overflow", "");
    await expect(waiting).toHaveJSProperty("inert", true);

    // Hovering and dismissing the bottom toast (#4) drops #3, #2, #1 into the 3 visible slots.
    await page.keyboard.press("Shift+Tab");
    await expect(outside).toBeFocused();
    await visibleDefault.nth(0).hover();
    await expect(visibleDefault.nth(0)).toHaveAttribute("data-stack", "");
    await expect(visibleDefault).toHaveCount(3);
    await expect(waiting).toHaveAttribute("data-overflow", "");

    await visibleDefault.nth(0).getByRole("button", { name: "Dismiss notification" }).click();
    await expect(openDefault).toHaveCount(3);
    await expect(visibleDefault).toHaveCount(3);
    await expect(waiting).not.toHaveAttribute("data-overflow");
    await expect(waiting).toHaveJSProperty("inert", false);
    await expect.poll(() => waiting.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
    await expect(visibleDefault.nth(0)).toContainText("Update available #3");
    await expect(visibleDefault.nth(1)).toContainText("Update available #2");
    await expect(visibleDefault.nth(2)).toContainText("Update available #1");

    // Clicking outside collapses the remaining 3 toasts back to overlap.
    await outside.click();
    await expect(visibleDefault.nth(0)).toHaveAttribute("data-overlap", "");
  });

  test("timer pauses while focused and resumes to auto-dismiss once focus leaves", async ({ page }) => {
    const now = new Date();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now);
    const trigger = page.getByRole("button", { name: "Short duration" });
    await trigger.focus();
    await trigger.press("Enter");

    const item = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);

    await page.keyboard.press("Alt+KeyT");
    await expect(item).toBeFocused();

    // Still open well past its 600ms duration while focused.
    await page.clock.runFor(800);
    await expect(item).toHaveCount(1);

    // Leave focus without dismissing -> timer resumes and auto-dismisses.
    await page.keyboard.press("Shift+Tab");
    await expect(trigger).toBeFocused();
    await page.clock.runFor(1000);
    await expect(item).toHaveCount(0);
  });

  test("dismissing one hovered toast keeps remaining toasts paused until leaving, and each keeps its own timer", async ({
    page,
  }) => {
    const now = new Date();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now);
    const shortBtn = page.getByRole("button", { name: "Short duration" });
    const outside = page.locator("#btn-outside");
    const open = defaultRegion(page).locator('[data-part="root"][data-state="open"]');

    await shortBtn.click();
    await page.clock.runFor(150);
    await shortBtn.click();
    await page.clock.runFor(150);
    await shortBtn.click();
    await expect(open).toHaveCount(3);

    // Hover to pause all 3 timers, then click Close on the front toast without leaving.
    await open.nth(0).hover({ force: true });
    await expect(open.nth(0)).toHaveAttribute("data-paused", "");
    await expect(open.nth(1)).toHaveAttribute("data-paused", "");
    await expect(open.nth(2)).toHaveAttribute("data-paused", "");

    await open.nth(0).getByRole("button", { name: "Dismiss notification" }).click();
    await expect(open).toHaveCount(2);

    // Remaining 2 toasts must stay paused past their 600ms duration while still active/focused.
    await page.clock.runFor(800);
    await expect(open).toHaveCount(2);

    // Clicking outside resumes their independent timers so both auto-dismiss cleanly.
    await outside.click();
    await page.clock.runFor(1000);
    await expect(open).toHaveCount(0);
  });

  test("hidden overflow toast pauses its timer until it drops into view", async ({ page }) => {
    const now = new Date();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now);
    const shortBtn = page.getByRole("button", { name: "Short duration" });
    const open = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    const visible = defaultRegion(page).locator('[data-part="root"][data-state="open"]:not([data-overflow])');

    // Fire 4 short-duration (600ms) toasts quickly so #1 enters overflow while #2, #3, #4 run.
    await shortBtn.click();
    await shortBtn.click();
    await shortBtn.click();
    await shortBtn.click();
    await expect(open).toHaveCount(4);
    await expect(visible).toHaveCount(3);

    // Capture toast #1's id while it is waiting in overflow.
    const firstToastId = await open.nth(3).getAttribute("id");
    expect(firstToastId).toBeTruthy();
    const firstToast = page.locator(`[id="${firstToastId}"]`);
    await expect(firstToast).toHaveAttribute("data-overflow", "");
    await expect(firstToast).toHaveAttribute("data-paused", "");

    // Advance 750ms: #2, #3, #4 expire on their 600ms timers, while #1 drops into view and stays open.
    await page.clock.runFor(750);
    await expect(firstToast).toHaveAttribute("data-state", "open");
    await expect(firstToast).not.toHaveAttribute("data-overflow");

    // Once visible, #1 finishes its own remaining timer and auto-dismisses.
    await page.clock.runFor(1000);
    await expect(open).toHaveCount(0);
  });

  test("modal Dialog open with toast: Escape closes Dialog and keeps toast open", async ({ page }) => {
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Project settings" });
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Notify from dialog" }).click();
    const item = erisRoot(page, "default").locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(item).toHaveCount(1);
  });

  test("clicking a toast close button while a Dialog is open keeps the Dialog open", async ({ page }) => {
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Project settings" });
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Notify from dialog" }).click();
    // A modal dialog hides the rest of the page from assistive tech, so locate the toast by part.
    const item = erisRoot(page, "default").locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);

    await item.locator('[data-part="close-trigger"]').click();
    await expect(item).toHaveCount(0);
    await expect(dialog).toBeVisible();
  });

  test("toast.promise transitions loading to success in place and keeps valid ARIA links", async ({
    page,
  }) => {
    // Hold the clock, so the promise stays pending until the loading checks are done.
    const now = Date.now();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now);
    await page.locator("#btn-promise").click();
    await page.clock.runFor(100);

    const item = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);
    await expect(item).toHaveAttribute("data-type", "loading");
    await expect(item.locator('[data-part="title"]')).toHaveText("Publishing release");
    await expect(item.locator('[data-part="description"]')).toHaveText("Running checks...");

    const initialId = await item.getAttribute("id");
    expect(initialId).toBeTruthy();

    // Focus the loading toast to confirm focus survives the in-place transition.
    await page.keyboard.press("Alt+KeyT");
    await expect(item).toBeFocused();

    // The 150ms promise resolves in place.
    await page.clock.runFor(100);
    await expect(item).toHaveAttribute("data-type", "success");
    await expect(item).toHaveCount(1);
    await expect(item).toHaveAttribute("id", initialId!);
    await expect(item).toBeFocused();
    await expect(item.locator('[data-part="title"]')).toHaveText("Published v1.2.0");
    await expect(item.locator('[data-part="description"]')).toHaveText("The new release is live.");

    const ariaLinks = await item.evaluate((el) => {
      const labelledBy = el.getAttribute("aria-labelledby");
      const describedBy = el.getAttribute("aria-describedby");
      return {
        labelledBy,
        describedBy,
        titleText: labelledBy ? document.getElementById(labelledBy)?.textContent : null,
        descText: describedBy ? document.getElementById(describedBy)?.textContent : null,
      };
    });
    expect(ariaLinks.labelledBy).toBeTruthy();
    expect(ariaLinks.describedBy).toBeTruthy();
    expect(ariaLinks.titleText).toBe("Published v1.2.0");
    expect(ariaLinks.descText).toBe("The new release is live.");
  });

  test("toast.promise transitions loading to error in place without unhandled rejection", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    // Hold the clock, so the promise stays pending until the loading checks are done.
    const now = Date.now();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now);
    await page.locator("#btn-promise-error").click();
    await page.clock.runFor(100);

    const item = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);
    await expect(item).toHaveAttribute("data-type", "loading");
    const initialId = await item.getAttribute("id");
    expect(initialId).toBeTruthy();

    await page.keyboard.press("Alt+KeyT");
    await expect(item).toBeFocused();

    await page.clock.runFor(100);
    await expect(item).toHaveAttribute("data-type", "error");
    await expect(item).toHaveCount(1);
    await expect(item).toHaveAttribute("id", initialId!);
    await expect(item).toBeFocused();
    await expect(item.locator('[data-part="title"]')).toHaveText("Publish failed");
    await expect(item.locator('[data-part="description"]')).toHaveText("Build timed out");
    expect(pageErrors).toEqual([]);
  });

  test("Alt+T and Escape still work cleanly after a view transition", async ({ page }) => {
    // Open a toast before navigating away to ensure teardown leaves no stale state.
    await page.getByRole("button", { name: "Show info" }).click();
    await expect(defaultRegion(page).locator('[data-part="root"][data-state="open"]')).toHaveCount(1);

    await leaveAndReturn(page, "Toast", "/toast");

    await page.getByRole("button", { name: "Show success" }).click();
    const item = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);
    await expect(item).toContainText("Changes saved");

    const outside = page.locator("#btn-outside");
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");
    await expect(item).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(item).toHaveCount(0);
    await expect(outside).toBeFocused();
  });

  test("mouse click followed by Alt+T shows focus ring and Escape steps through toasts back to origin", async ({
    page,
  }) => {
    const infoBtn = page.getByRole("button", { name: "Show info" });
    await infoBtn.click();
    await infoBtn.click();

    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(openToasts).toHaveCount(2);

    // Mouse click set pointer modality; Alt+T must still apply a visible focus ring attribute
    // and Escape must still hand off focus rather than dropping it to <body>.
    await page.keyboard.press("Alt+KeyT");
    await expect(openToasts.nth(0)).toBeFocused();
    await expect(openToasts.nth(0)).toHaveAttribute("data-hotkey-focus", "");

    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(1);
    await expect(openToasts.nth(0)).toBeFocused();
    await expect(openToasts.nth(0)).toHaveAttribute("data-hotkey-focus", "");

    await page.keyboard.press("Escape");
    await expect(openToasts).toHaveCount(0);
    await expect(infoBtn).toBeFocused();
  });

  test("extra modifiers (Ctrl+Alt+T, Shift+Alt+T) do not trigger the Alt+T shortcut", async ({ page }) => {
    await page.getByRole("button", { name: "Show info" }).click();
    const openToasts = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(openToasts).toHaveCount(1);

    const input = page.locator("#text-input");
    await input.focus();

    await page.keyboard.press("Control+Alt+KeyT");
    await expect(input).toBeFocused();

    await page.keyboard.press("Shift+Alt+KeyT");
    await expect(input).toBeFocused();
  });

  test("action callback moving focus elsewhere is not yanked back to origin", async ({ page }) => {
    const now = new Date();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now);
    const trigger = page.getByRole("button", { name: "Action moves focus" });
    await trigger.focus();
    await trigger.press("Enter");

    const item = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);

    await page.keyboard.press("Alt+KeyT");
    await expect(item).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(item.getByRole("button", { name: "Focus note" })).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(item).toHaveCount(0);
    await expect(page.locator("#text-input")).toBeFocused();

    // Advance past REGION.BLUR microtasks to verify focus stays on #text-input.
    await page.clock.runFor(100);
    await expect(page.locator("#text-input")).toBeFocused();
  });

  test("Escape inside a focused toast while a Popover is open dismisses the toast, not the Popover", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Open popover" }).click();
    const popover = page.getByRole("dialog", { name: "Quick share" });
    await expect(popover).toBeVisible();

    const notifyBtn = popover.getByRole("button", { name: "Notify from popover" });
    await notifyBtn.click();

    const item = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);

    await page.keyboard.press("Alt+KeyT");
    await expect(item).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(item).toHaveCount(0);
    await expect(popover).toBeVisible();
    await expect(notifyBtn).toBeFocused();
  });

  test("Alt+T while a modal Dialog is open stays inside the Dialog and does not corrupt later natural Tab", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Project settings" });
    await expect(dialog).toBeVisible();

    const notifyBtn = dialog.getByRole("button", { name: "Notify from dialog" });
    await notifyBtn.click();

    // Live region stays exposed to assistive tech while modal is open (data-live-announcer).
    await expect(erisRoot(page, "default")).not.toHaveAttribute("aria-hidden", "true");
    const item = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);

    await page.keyboard.press("Alt+KeyT");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Natural Tab into and past the toast must not trap focus after the earlier Alt+T in Dialog.
    const lastPageBtn = page.getByRole("button", { name: "Open popover" });
    await lastPageBtn.focus();
    await page.keyboard.press("Tab");
    await expect(item).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(lastPageBtn).not.toBeFocused();
  });

  test("setPosition moves the one default toaster through all six viewport positions", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const root = erisRoot(page, "default");
    const item = defaultRegion(page).locator('[data-part="root"][data-state="open"]');

    for (const position of POSITIONS) {
      await page.locator(`#btn-pos-${position.id}`).click();
      await expect(root).toHaveAttribute("data-position", position.id);
      await expect(item).toHaveCount(1);
      await expectToastAt(page, item, position);

      await item.locator('[data-part="close-trigger"]').click();
      await expect(item).toHaveCount(0);
    }

    await expect(page.locator('[data-eris="toast"]')).toHaveCount(2);
  });

  test("moving position with toasts open keeps one queue in one region", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const root = erisRoot(page, "default");
    const openDefault = defaultRegion(page).locator('[data-part="root"][data-state="open"]');
    const openAnywhere = page.locator('[data-eris="toast"] [data-part="root"][data-state="open"]');

    const info = page.getByRole("button", { name: "Show info" });
    await info.click();
    await info.click();
    await expect(openDefault).toHaveCount(2);
    await expect.poll(() => openPlacements(openDefault)).toEqual(["bottom-right", "bottom-right"]);

    await page.locator("#btn-pos-top-left").click();
    await expect(root).toHaveAttribute("data-position", "top-left");
    await expect(openDefault).toHaveCount(3);
    await expect(openAnywhere).toHaveCount(3);
    await expect.poll(() => openPlacements(openDefault)).toEqual(["top-left", "top-left", "top-left"]);

    // A fourth toast keeps #1 alive tucked behind the 3 visible cards, and all four move together.
    await page.locator("#btn-pos-bottom-center").click();
    await expect(root).toHaveAttribute("data-position", "bottom-center");
    await expect(openDefault).toHaveCount(4);
    await expect(openAnywhere).toHaveCount(4);
    const visibleDefault = defaultRegion(page).locator(
      '[data-part="root"][data-state="open"]:not([data-overflow])',
    );
    await expect(visibleDefault).toHaveCount(3);
    await expect(visibleDefault.nth(0)).toContainText("Position: bottom-center");
    await expect(visibleDefault.nth(1)).toContainText("Position: top-left");
    await expect(visibleDefault.nth(2)).toContainText("Update available #2");
    await expect(openDefault.nth(3)).toContainText("Update available #1");
    await expect(openDefault.nth(3)).toHaveAttribute("data-overflow", "");
    await expect
      .poll(() => openPlacements(visibleDefault))
      .toEqual(["bottom-center", "bottom-center", "bottom-center"]);

    await expect(page.locator('[data-eris="toast"]')).toHaveCount(2);
  });

  test("setPosition while a modal Dialog is open still lets the toast close without closing the Dialog", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Project settings" });
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Notify from dialog" }).click();
    // A modal dialog hides the rest of the page from assistive tech, so locate the toast by part.
    const root = erisRoot(page, "default");
    const item = root.locator('[data-part="root"][data-state="open"]');
    await expect(item).toHaveCount(1);

    await dialog.getByRole("button", { name: "Move toasts to top left" }).click();
    await expect(root).toHaveAttribute("data-position", "top-left");
    await expectToastAt(page, item, { id: "top-left", v: "top", h: "left" });
    await expect(dialog).toBeVisible();

    await item.locator('[data-part="close-trigger"]').click();
    await expect(item).toHaveCount(0);
    await expect(dialog).toBeVisible();
  });

  test("two toasters sharing top-right keep unique region IDs and independent hotkeys", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("#btn-overlap").click();
    await page.locator("#btn-pos-top-right").click();

    const defaultGroup = defaultRegion(page);
    const overlapGroup = overlapRegion(page);
    const defaultId = await defaultGroup.getAttribute("id");
    const overlapId = await overlapGroup.getAttribute("id");
    expect(defaultId).toBeTruthy();
    expect(overlapId).toBeTruthy();
    expect(defaultId).not.toBe(overlapId);

    const overlapToast = overlapGroup.locator('[data-part="root"][data-state="open"]');
    const defaultToast = defaultGroup.locator('[data-part="root"][data-state="open"]');
    await expect(overlapToast).toHaveCount(1);
    await expect(defaultToast).toHaveCount(1);

    const outside = page.locator("#btn-outside");
    await outside.focus();
    await page.keyboard.press("Alt+KeyO");
    await expect(overlapToast).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(overlapToast).toHaveCount(0);
    await expect(defaultToast).toHaveCount(1);
    await expect(outside).toBeFocused();
  });

  test("two toasters sharing the default hotkey focus only one cleanly", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => {
      document.dispatchEvent(new Event("astro:before-swap"));
      const overlap = document.querySelector<HTMLElement>('[data-eris="toast"][data-eris-id="overlap"]');
      if (overlap) {
        delete overlap.dataset.hotkey;
        overlap.dataset.label = "Stacked notifications";
      }
      document.dispatchEvent(new Event("astro:page-load"));
    });

    await page.getByRole("button", { name: "Show info" }).click();
    await page.locator("#btn-overlap").click();

    const defaultToast = erisRoot(page, "default").locator('[data-part="root"][data-state="open"]');
    const overlapToast = erisRoot(page, "overlap").locator('[data-part="root"][data-state="open"]');
    await expect(defaultToast).toHaveCount(1);
    await expect(overlapToast).toHaveCount(1);

    const outside = page.locator("#btn-outside");
    await outside.focus();
    await page.keyboard.press("Alt+KeyT");

    await expect(defaultToast).toBeFocused();
    await expect(defaultToast).toHaveAttribute("data-hotkey-focus", "");
    await expect(overlapToast).not.toBeFocused();
    await expect(overlapToast).not.toHaveAttribute("data-hotkey-focus");

    // Wait a tick to ensure the second toaster's hotkey handler did not run and steal focus.
    await page.evaluate(() => new Promise((resolve) => window.setTimeout(resolve, 0)));
    await expect(defaultToast).toBeFocused();
    await expect(overlapToast).not.toHaveAttribute("data-hotkey-focus");

    await page.keyboard.press("Escape");
    await expect(defaultToast).toHaveCount(0);
    await expect(overlapToast).toHaveCount(1);
    await expect(outside).toBeFocused();
  });

  test("has no serious accessibility violations with multiple toasts open", async ({ page }) => {
    await page.getByRole("button", { name: "Show info" }).click();
    await page.getByRole("button", { name: "Show error" }).click();
    await page.getByRole("button", { name: "With action" }).click();
    await page.locator("#btn-overlap").click();

    await expect(defaultRegion(page).locator('[data-part="root"][data-state="open"]')).toHaveCount(3);
    await page.keyboard.press("Alt+KeyT");
    await expectNoSeriousViolations(page);
  });
});
