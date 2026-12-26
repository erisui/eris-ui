import { expect, test, type Page } from "@playwright/test";
import { erisRoot, expectNoSeriousViolations, leaveAndReturn, settled } from "./helpers";

const trigger = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const nav = (page: Page) => page.getByRole("dialog", { name: "Menu", exact: true });

/** Open the menu in the blurred header and wait until it has focus and has stopped moving. */
async function openNav(page: Page) {
  await trigger(page, "Open menu").click();
  await settled(nav(page));
  await expect(nav(page).getByRole("link", { name: "Pricing" })).toBeFocused();
}

async function expectUnlocked(page: Page) {
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  await expect(page.locator("body")).not.toHaveCSS("pointer-events", "none");
  await expect(page.locator("main")).not.toHaveAttribute("aria-hidden");
}

test.describe("Sheet", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sheet");
    await expect(erisRoot(page, "nav")).toHaveAttribute("data-ready", "");
  });

  test("opens as a named modal, traps focus, and Escape returns focus to the trigger", async ({ page }) => {
    const open = trigger(page, "Open right");
    await open.focus();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "From the right" });
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await expect(sheet).toHaveAccessibleDescription("This sheet slides in from the right edge.");
    const done = sheet.getByRole("button", { name: "Done" });
    await expect(done).toBeFocused();
    await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
    await page.keyboard.press("Tab");
    await expect(done).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(done).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(open).toBeFocused();
    await expectUnlocked(page);
  });

  for (const side of ["top", "right", "bottom", "left"] as const) {
    test(`${side}: sits on its edge and slides there and back`, async ({ page }) => {
      const sheet = page.getByRole("dialog", { name: `From the ${side}` });
      await trigger(page, `Open ${side}`).click();
      const box = await settled(sheet);
      const gap = {
        top: box.y,
        left: box.x,
        right: 390 - box.x - box.width,
        bottom: 844 - box.y - box.height,
      };
      expect(gap[side]).toBeCloseTo(0, 0);
      const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;
      expect(gap[opposite[side]]).toBeGreaterThanOrEqual(48);

      // Record each frame between closing and hiding.
      const frames = await sheet.evaluate(async (el) => {
        const seen: { x: number; y: number }[] = [];
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        do {
          await new Promise(requestAnimationFrame);
          const { x, y } = el.getBoundingClientRect();
          if (el.checkVisibility()) seen.push({ x, y });
        } while (el.checkVisibility());
        return seen;
      });
      const last = frames.at(-1)!;
      const moved = { x: Math.sign(Math.round(last.x - box.x)), y: Math.sign(Math.round(last.y - box.y)) };
      expect(moved).toEqual(
        { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } }[side],
      );
    });
  }

  test("a click on the backdrop or a SheetClose closes it", async ({ page }) => {
    await openNav(page);
    await page.mouse.click(10, 400);
    await expect(nav(page)).toBeHidden();
    await openNav(page);
    await trigger(page, "Close menu").click();
    await expect(nav(page)).toBeHidden();
    await expect(trigger(page, "Open menu")).toBeFocused();
  });

  test("covers the screen from inside a header with backdrop-blur, also while it closes", async ({
    page,
  }) => {
    await expect(page.locator("#blurred-header")).not.toHaveCSS("backdrop-filter", "none");
    await openNav(page);
    const heights = await nav(page).evaluate(async (el) => {
      const backdrop = el.parentElement!.querySelector('[data-part="backdrop"]')!;
      const read = () => [el.getBoundingClientRect().height, backdrop.getBoundingClientRect().height];
      const seen = [read()];
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      seen.push(read());
      return seen;
    });
    expect(heights).toEqual([
      [844, 844],
      [844, 844],
    ]);
  });

  test("the trigger and close button keep the attributes they were given", async ({ page }) => {
    const open = page.locator("#open-nav");
    await expect(open).toHaveAccessibleName("Open menu");
    await expect(open).toHaveAttribute("data-analytics", "open-nav");
    await open.click();
    await expect(open).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#close-nav")).toHaveAttribute("data-analytics", "close-nav");
    await page.locator("#close-nav").click();
    await expect(open).toBeFocused();
    await expect(trigger(page, "Unavailable")).toBeDisabled();
  });

  test("SheetTrigger works inside a Menu and SheetClose inside Tabs", async ({ page }) => {
    await trigger(page, "Actions").click();
    await expect(page.getByRole("menu")).toBeVisible();
    await erisRoot(page, "nested").getByText("Details", { exact: true }).first().click();
    const sheet = page.getByRole("dialog", { name: "Details" });
    await settled(sheet);
    await sheet.getByRole("tab", { name: "Two" }).click();
    await expect(sheet.getByText("Second panel.")).toBeVisible();
    await sheet.getByRole("tab", { name: "One" }).click();
    await sheet.getByRole("button", { name: "Close from tab" }).click();
    await expect(sheet).toBeHidden();
    await expectUnlocked(page);
  });

  test("honours closeOnEscape, closeOnInteractOutside, initialFocus, finalFocus and aria-label", async ({
    page,
  }) => {
    await trigger(page, "Open locked").click();
    const sheet = page.getByRole("dialog", { name: "Locked sheet" });
    await expect(sheet.getByRole("textbox", { name: "Name" })).toBeFocused();
    await page.keyboard.press("Escape");
    await page.mouse.click(10, 400);
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.locator("#options-heading")).toBeFocused();
  });

  test("closes and unlocks the page when a breakpoint hides it", async ({ page }) => {
    await openNav(page);
    await page.setViewportSize({ width: 1200, height: 800 });
    await expect(erisRoot(page, "nav")).toHaveAttribute("data-state", "closed");
    await expectUnlocked(page);
    await expect(page.locator("main")).toBeFocused();
  });

  test("content taller than the screen scrolls inside the sheet", async ({ page }) => {
    await trigger(page, "Open bottom").click();
    const sheet = page.getByRole("dialog", { name: "From the bottom" });
    const panel = sheet.locator("> div");
    await panel.evaluate((el) => {
      const filler = document.createElement("div");
      filler.style.cssText = "height: 2000px; flex: none";
      el.insertBefore(filler, el.lastElementChild);
    });
    expect((await settled(sheet)).height).toBeCloseTo(844 * 0.85, 0);
    const done = sheet.getByRole("button", { name: "Done" });
    await panel.evaluate((el) => (el.scrollTop = 0));
    await expect(done).not.toBeInViewport();
    await page.mouse.move(195, 600);
    await page.mouse.wheel(0, 3000);
    await expect(done).toBeInViewport({ ratio: 1 });
  });

  test("a new-tab link leaves the sheet open", async ({ page, context }) => {
    await openNav(page);
    const popup = context.waitForEvent("page");
    await nav(page).getByRole("link", { name: "New tab" }).click();
    await (await popup).close();
    await expect(nav(page)).toBeVisible();
  });

  for (const router of [true, false]) {
    test.describe(router ? "links with ClientRouter" : "links without ClientRouter", () => {
      test.beforeEach(async ({ page }) => {
        // The router ignores clicks on a page without this tag.
        if (!router)
          await page.locator('meta[name="astro-view-transitions-enabled"]').evaluate((el) => el.remove());
      });

      test("a same-page link closes the sheet, scrolls, and Tab continues there", async ({ page }) => {
        await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
        await openNav(page);
        await nav(page).getByRole("link", { name: "Pricing" }).click();
        await expect(nav(page)).toBeHidden();
        await expect(page).toHaveURL(/\/sheet#pricing$/);
        const top = () =>
          page.locator("#pricing").evaluate((el) => Math.abs(Math.round(el.getBoundingClientRect().top)));
        await expect.poll(top).toBe(0);
        await page.keyboard.press("Tab");
        await expect(page.getByRole("link", { name: "First link in pricing" })).toBeFocused();
        await expectUnlocked(page);
        expect(await page.evaluate(() => "stayed" in window)).toBe(true);

        // Following the same link again, from the top, still scrolls.
        await page.evaluate(() => window.scrollTo(0, 0));
        await openNav(page);
        await nav(page).getByRole("link", { name: "Pricing" }).click();
        await expect.poll(top).toBe(0);

        await page.goBack();
        await expect(page).toHaveURL(/\/sheet$/);
      });

      test("a link to another page goes there with the page unlocked, and Back works", async ({ page }) => {
        await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
        await openNav(page);
        await nav(page).getByRole("link", { name: "Other page" }).click();
        await expect(page).toHaveURL(/\/second$/);
        expect(await page.evaluate(() => "stayed" in window)).toBe(router);
        await expectUnlocked(page);
        await page.goBack();
        await expect(page).toHaveURL(/\/sheet$/);
        await expect(nav(page)).toBeHidden();
        await expectUnlocked(page);
        await page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"));
        await openNav(page);
      });
    });
  }

  test("still works after a view transition", async ({ page }) => {
    await leaveAndReturn(page, "Sheet", "/sheet");
    await openNav(page);
    await page.keyboard.press("Escape");
    await expect(nav(page)).toBeHidden();
    await expect(trigger(page, "Open menu")).toBeFocused();
  });

  test("has no serious accessibility violations, closed and open", async ({ page }) => {
    await expectNoSeriousViolations(page);
    await openNav(page);
    await expectNoSeriousViolations(page);
  });
});

test("a same-page link keeps its scroll on iOS, where unlocking the page restores the old position", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { value: undefined });
    Object.defineProperty(navigator, "platform", { value: "iPhone" });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sheet");
  await openNav(page);
  await expect(page.locator("body")).toHaveCSS("position", "fixed");
  await nav(page).getByRole("link", { name: "Pricing" }).click();
  await expect(nav(page)).toBeHidden();
  await expect
    .poll(() =>
      page.locator("#pricing").evaluate((el) => Math.abs(Math.round(el.getBoundingClientRect().top))),
    )
    .toBe(0);
});

/** Drag one finger through the points, as real touch input, so the browser also scrolls and taps. */
async function swipe(page: Page, points: [number, number][], ms: number, release = true) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: [number, number]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  await touch("touchStart", points[0]);
  const steps = Math.max(2, Math.round(ms / 16 / (points.length - 1)));
  for (let leg = 1; leg < points.length; leg++) {
    const [from, to] = [points[leg - 1], points[leg]];
    for (let i = 1; i <= steps; i++) {
      await touch("touchMove", [
        from[0] + ((to[0] - from[0]) * i) / steps,
        from[1] + ((to[1] - from[1]) * i) / steps,
      ]);
      await page.waitForTimeout(16);
    }
  }
  const end = async () => {
    await touch("touchEnd");
    await cdp.detach();
  };
  if (release) await end();
  return end;
}

const outwards = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] } as const;

test.describe("Sheet swipe", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await page.goto("/sheet");
    await expect(erisRoot(page, "nav")).toHaveAttribute("data-ready", "");
  });

  /** Open a sheet and return it with its resting box. */
  const open = async (page: Page, button: string, name: string) => {
    await trigger(page, button).tap();
    const sheet = page.getByRole("dialog", { name });
    return { sheet, box: await settled(sheet) };
  };

  for (const [side, out] of Object.entries(outwards)) {
    test(`${side}: a short slow drag springs back, a long one closes`, async ({ page }) => {
      const { sheet, box } = await open(page, `Open ${side}`, `From the ${side}`);
      const size = out[0] ? box.width : box.height;
      const start: [number, number] = [box.x + box.width / 2, box.y + box.height / 2];
      const to = (share: number): [number, number] => [
        start[0] + out[0] * size * share,
        start[1] + out[1] * size * share,
      ];

      // It follows the finger, then goes back.
      const release = await swipe(page, [start, to(0.25), to(0.25)], 700, false);
      const held = (await sheet.boundingBox())!;
      expect(Math.abs(held.x - box.x) + Math.abs(held.y - box.y)).toBeCloseTo(size * 0.25, -1);
      const backdrop = sheet.locator("xpath=preceding-sibling::*");
      expect(Number(await backdrop.evaluate((el) => getComputedStyle(el).opacity))).toBeCloseTo(0.75, 1);
      await release();
      expect(await settled(sheet)).toEqual(box);
      await expect(backdrop).toHaveCSS("opacity", "1");

      // Dragging the other way does not pull it off its edge.
      const releaseInwards = await swipe(page, [start, to(-0.3)], 400, false);
      expect(await sheet.boundingBox()).toEqual(box);
      await releaseInwards();
      await expect(sheet).toBeVisible();

      await swipe(page, [start, to(0.45), to(0.7), to(0.7)], 900);
      await expect(sheet).toBeHidden();
      await expect(trigger(page, `Open ${side}`)).toBeFocused();
      await expectUnlocked(page);

      // It opens in place again.
      expect((await open(page, `Open ${side}`, `From the ${side}`)).box).toEqual(box);
    });
  }

  test("a short fast flick closes it", async ({ page }) => {
    const { sheet } = await open(page, "Open right", "From the right");
    // Zag closes on speed, read from performance.now(). Tick it 16ms a move, so a slow machine still flicks.
    await page.evaluate(() => {
      let now = performance.now();
      performance.now = () => now;
      window.addEventListener("touchmove", () => (now += 16), { capture: true });
    });
    await swipe(
      page,
      [
        [200, 500],
        [290, 500],
      ],
      60,
    );
    await expect(sheet).toBeHidden();
    await expectUnlocked(page);
  });

  for (const side of ["right", "bottom"] as const) {
    test(`${side}: scrolling a long menu scrolls it and never closes it`, async ({ page }) => {
      const { sheet, box } = await open(page, `Long ${side}`, `Long from the ${side}`);
      const panel = sheet.locator("> div");
      const top = () => panel.evaluate((el) => el.scrollTop);
      await swipe(
        page,
        [
          [200, 700],
          [205, 400],
        ],
        300,
      );
      await expect.poll(top).toBeGreaterThan(200);
      expect(await settled(sheet)).toEqual(box);

      // Back up in one long pull that goes on past the top, a little sideways.
      await panel.evaluate((el) => (el.scrollTop = 100));
      await swipe(
        page,
        [
          [200, 300],
          [215, 800],
        ],
        400,
      );
      await expect.poll(top).toBe(0);
      await expect(sheet).toHaveAttribute("data-state", "open");
      expect(await settled(sheet)).toEqual(box);

      // From the top, a new swipe towards the edge closes it.
      await swipe(
        page,
        side === "right"
          ? [
              [150, 500],
              [380, 505],
            ]
          : [
              [200, 300],
              [205, 800],
            ],
        300,
      );
      await expect(sheet).toBeHidden();
    });
  }

  test("links and buttons respond to a tap, and a drag that starts on a link does not follow it", async ({
    page,
  }) => {
    const { sheet, box } = await open(page, "Open menu", "Menu");
    const link = (await sheet.getByRole("link", { name: "Other page" }).boundingBox())!;
    const y = link.y + link.height / 2;
    await swipe(
      page,
      [
        [link.x + 20, y],
        [link.x + 70, y],
        [link.x + 70, y],
      ],
      600,
    );
    expect(await settled(sheet)).toEqual(box);
    await expect(page).toHaveURL(/\/sheet$/);

    await sheet.getByRole("button", { name: "Close menu" }).tap();
    await expect(sheet).toBeHidden();
    await trigger(page, "Open menu").tap();
    await settled(sheet);
    await sheet.getByRole("link", { name: "Pricing" }).tap();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/#pricing$/);
  });

  test("Escape and a tap outside still close it after a drag that sprang back", async ({ page }) => {
    const { sheet } = await open(page, "Open right", "From the right");
    const nudge = () =>
      swipe(
        page,
        [
          [200, 500],
          [240, 500],
          [240, 500],
        ],
        600,
      );
    await nudge();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await open(page, "Open right", "From the right");
    await nudge();
    await page.touchscreen.tap(20, 500);
    await expect(sheet).toBeHidden();
    await expectUnlocked(page);
  });

  test("a mouse drag does not move it, so text can be selected", async ({ page }) => {
    const { sheet, box } = await open(page, "Open right", "From the right");
    const text = (await sheet.getByText("This sheet slides in").boundingBox())!;
    await page.mouse.move(text.x + 2, text.y + 8);
    await page.mouse.down();
    await page.mouse.move(text.x + 200, text.y + 8, { steps: 10 });
    expect(await sheet.boundingBox()).toEqual(box);
    expect(await page.evaluate(() => getSelection()!.toString().length)).toBeGreaterThan(5);
    await page.mouse.up();
    await expect(sheet).toBeVisible();
  });

  test("a Dialog inside the sheet covers the screen, and a finger in it does not drag the sheet", async ({
    page,
  }) => {
    const { sheet } = await open(page, "With a dialog", "With a dialog");
    await sheet.getByRole("button", { name: "Open dialog" }).tap();
    const dialog = page.getByRole("dialog", { name: "In a sheet" });
    await settled(dialog);
    const backdrop = erisRoot(page, "in-sheet").locator('[data-part="backdrop"]');
    expect(await backdrop.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
    const box = (await dialog.boundingBox())!;
    await swipe(
      page,
      [
        [box.x + 20, box.y + 20],
        [box.x + 300, box.y + 20],
      ],
      100,
    );
    await expect(sheet).toHaveAttribute("data-state", "open");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(sheet).toBeVisible();
  });

  test.describe("with prefers-reduced-motion: reduce", () => {
    test.use({ reducedMotion: "reduce" });

    test("fades out where the finger left it, and goes back without sliding", async ({ page }) => {
      const { sheet, box } = await open(page, "Open right", "From the right");
      await swipe(
        page,
        [
          [200, 500],
          [250, 500],
          [250, 500],
        ],
        600,
      );
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      expect(await sheet.boundingBox()).toEqual(box);

      const release = await swipe(
        page,
        [
          [100, 500],
          [300, 500],
          [300, 500],
        ],
        600,
        false,
      );
      const held = (await sheet.boundingBox())!.x;
      await sheet.evaluate((el) => {
        const seen: { x: number; opacity: number }[] = ((window as unknown as { seen: unknown }).seen = []);
        const read = () => {
          if (el.checkVisibility()) {
            seen.push({ x: el.getBoundingClientRect().x, opacity: Number(getComputedStyle(el).opacity) });
          }
          requestAnimationFrame(read);
        };
        read();
      });
      await release();
      await expect(sheet).toBeHidden();
      const seen = await page.evaluate(
        () => (window as unknown as { seen: { x: number; opacity: number }[] }).seen,
      );
      expect(seen.some(({ opacity }) => opacity > 0 && opacity < 1)).toBe(true);
      for (const { x } of seen) expect(x).toBeCloseTo(held, 0);
    });
  });
});

test.describe("Sheet with prefers-reduced-motion: reduce", () => {
  test.use({ reducedMotion: "reduce" });

  test("fades without sliding", async ({ page }) => {
    await page.goto("/sheet");
    await trigger(page, "Open left").click();
    const sheet = page.getByRole("dialog", { name: "From the left" });
    await settled(sheet);
    const frames = await sheet.evaluate(async (el) => {
      const seen: { x: number; opacity: number }[] = [];
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      do {
        await new Promise(requestAnimationFrame);
        seen.push({ x: el.getBoundingClientRect().x, opacity: Number(getComputedStyle(el).opacity) });
      } while (el.checkVisibility());
      return seen;
    });
    expect(frames.some(({ opacity }) => opacity > 0 && opacity < 1)).toBe(true);
    expect(frames.every(({ x }) => x === 0)).toBe(true);
  });
});

test.describe("Sheet without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("stays hidden", async ({ page }) => {
    await page.goto("/sheet");
    await expect(trigger(page, "Open right")).toBeVisible();
    for (const part of await page.locator('[data-eris="sheet"] [data-part="content"]').all()) {
      await expect(part).toBeHidden();
    }
  });
});
