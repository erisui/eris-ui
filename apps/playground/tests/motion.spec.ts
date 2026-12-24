import { expect, test, type Locator, type Page } from "@playwright/test";
import { erisRoot, settled } from "./helpers";

/**
 * Open the Share popover and return the keyframes of each animation that starts on it,
 * caught as it starts so a short animation cannot finish before it is read.
 */
const popoverKeyframes = async (page: Page) => {
  await page.goto("/popover");
  await expect(erisRoot(page, "basic")).toHaveAttribute("data-ready", "");
  await page.evaluate(() => {
    const seen: Keyframe[][] = ((window as unknown as { seen: Keyframe[][] }).seen = []);
    document.addEventListener("animationstart", (event) => {
      if (!(event.target as Element).matches('[role="dialog"]')) return;
      for (const animation of (event.target as Element).getAnimations()) {
        seen.push((animation.effect as KeyframeEffect).getKeyframes());
      }
    });
  });
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Share this page", exact: true })).toBeVisible();
  const seen = () => page.evaluate(() => (window as unknown as { seen: Keyframe[][] }).seen);
  await expect.poll(async () => (await seen()).length).toBeGreaterThan(0);
  // Each animation's own keyframes must change, not just a property be present.
  const changes = (values: unknown[]) => new Set(values).size > 1;
  const animations = await seen();
  return {
    fades: animations.some((frames) => changes(frames.map((frame) => frame.opacity))),
    moves: animations.some((frames) => changes(frames.map((frame) => frame.transform ?? "none"))),
  };
};

/** Close an open panel with Escape and return what each frame between closing and hiding showed. */
const closingFrames = async (page: Page, panel: Locator) => {
  await settled(panel);
  await panel.evaluate((el) => {
    const frames: { opacity: number; left: number; top: number; height: number; moves: boolean }[] = [];
    (window as unknown as { frames: typeof frames }).frames = frames;
    const read = () => {
      const { opacity, transform, pointerEvents } = getComputedStyle(el);
      if (el.dataset.state === "closed" && el.checkVisibility()) {
        const { left, top, height } = el.getBoundingClientRect();
        if (pointerEvents !== "none") throw new Error("a closing panel still takes clicks");
        frames.push({ opacity: Number(opacity), left, top, height, moves: transform !== "none" });
      }
      requestAnimationFrame(read);
    };
    read();
  });
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  return page.evaluate(
    () =>
      (
        window as unknown as {
          frames: { opacity: number; left: number; top: number; height: number; moves: boolean }[];
        }
      ).frames,
  );
};

const panels = [
  { name: "dialog", path: "/", id: "create-project", part: "content" },
  { name: "dialog backdrop", path: "/", id: "create-project", part: "backdrop" },
  { name: "popover", path: "/popover", id: "basic", part: "content" },
  { name: "menu", path: "/menu", id: "actions", part: "content" },
  { name: "select", path: "/select", id: "framework", part: "content" },
  { name: "date picker", path: "/date-picker", id: "basic", part: "content" },
];

test.describe("Motion", () => {
  for (const { name, path, id, part } of panels) {
    test(`a closing ${name} fades out in place`, async ({ page }) => {
      await page.goto(path);
      const root = erisRoot(page, id);
      await root.locator('[data-part="trigger"]').click();
      const panel = root.locator(`[data-part="${part}"]`);
      const open = await settled(panel);
      const frames = await closingFrames(page, panel);
      expect(frames.some(({ opacity }) => opacity > 0 && opacity < 1)).toBe(true);
      for (const frame of frames) {
        // It shrinks by 2% at most, and must not jump away from where it was.
        expect(Math.abs(frame.left - open.x)).toBeLessThan(open.width * 0.02 + 1);
        expect(Math.abs(frame.top - open.y)).toBeLessThan(open.height * 0.02 + 1);
      }
    });
  }

  test("a closing combobox keeps its filtered list while it fades", async ({ page }) => {
    await page.goto("/combobox");
    const root = erisRoot(page, "framework");
    await root.getByRole("combobox").fill("as");
    const panel = root.locator('[data-part="content"]');
    const open = await settled(panel);
    const frames = await closingFrames(page, panel);
    expect(frames.length).toBeGreaterThan(1);
    for (const { height } of frames) expect(height).toBeLessThanOrEqual(open.height + 1);
    // The full list is back the next time it opens.
    await root.locator('[data-part="trigger"]').click();
    await expect(root.getByRole("option")).toHaveCount(await root.locator('[data-part="item"]').count());
  });

  test("a closing tooltip fades out", async ({ page }) => {
    await page.goto("/tooltip");
    const root = erisRoot(page, "instant");
    await root.getByRole("button").hover();
    const frames = await closingFrames(page, root.locator('[data-tooltip-part="content"]'));
    expect(frames.some(({ opacity }) => opacity > 0 && opacity < 1)).toBe(true);
  });

  test("a pressed button shrinks, except in a group or where a panel is anchored to it", async ({ page }) => {
    const press = async (button: Locator) => {
      await button.hover();
      await page.mouse.down();
      const scale = () => button.evaluate((el) => getComputedStyle(el).scale);
      await page.waitForTimeout(250);
      const pressed = await scale();
      await page.mouse.up();
      return pressed;
    };
    await page.goto("/");
    expect(await press(page.getByRole("button", { name: "Create project", exact: true }))).toBe("0.97");
    await page.goto("/popover");
    expect(await press(erisRoot(page, "basic").locator('[data-part="trigger"]'))).toBe("1");
    await page.goto("/menu");
    expect(await press(erisRoot(page, "actions").locator('[data-part="trigger"]'))).toBe("1");
    await page.goto("/button-group");
    expect(await press(page.getByRole("group", { name: "Zoom" }).getByRole("button").first())).toBe("1");
  });

  test("a popover pops in with movement by default", async ({ page }) => {
    expect(await popoverKeyframes(page)).toEqual({ fades: true, moves: true });
  });

  test.describe("with prefers-reduced-motion: reduce", () => {
    test.use({ reducedMotion: "reduce" });

    test("a popover fades in without moving", async ({ page }) => {
      expect(await popoverKeyframes(page)).toEqual({ fades: true, moves: false });
    });

    test("a popover fades out without moving", async ({ page }) => {
      await page.goto("/popover");
      const root = erisRoot(page, "basic");
      await root.locator('[data-part="trigger"]').click();
      const frames = await closingFrames(page, root.locator('[data-part="content"]'));
      expect(frames.some(({ opacity }) => opacity > 0 && opacity < 1)).toBe(true);
      expect(frames.every(({ moves }) => !moves)).toBe(true);
    });

    test("a pressed button does not shrink", async ({ page }) => {
      await page.goto("/");
      const button = page.getByRole("button", { name: "Create project", exact: true });
      await button.hover();
      await page.mouse.down();
      await expect(button).toHaveCSS("scale", "1");
    });

    test("the tabs indicator jumps instead of sliding", async ({ page }) => {
      await page.goto("/tabs");
      const settings = erisRoot(page, "settings");
      await expect(settings).toHaveAttribute("data-ready", "");
      const indicator = settings.locator('[data-part="indicator"]');
      await expect(indicator).toHaveCSS("transition-duration", "0s");
      await settings.getByRole("tab", { name: "Password", exact: true }).click();
      expect(await indicator.evaluate((el) => el.getAnimations().length)).toBe(0);
    });

    test("the accordion chevron turns at once", async ({ page }) => {
      await page.goto("/accordion");
      const chevron = erisRoot(page, "faq").getByRole("button").first().locator("svg");
      await expect(chevron).toHaveCSS("transition-property", "none");
    });

    test("the switch thumb jumps, and only its colour fades", async ({ page }) => {
      await page.goto("/switch");
      const thumb = erisRoot(page, "basic").locator('[data-part="thumb"]');
      await expect(thumb).toHaveCSS("transition-property", "background-color");
    });
  });
});
