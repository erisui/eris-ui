import { expect, test } from "@playwright/test";
import { expectNoSeriousViolations, settled } from "./helpers";

const trigger = (page: import("@playwright/test").Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test.describe("Dialog", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("opens on click, moves focus inside, closes on Escape and returns focus", async ({ page }) => {
    const open = trigger(page, "Create project");
    // A modal hides the rest of the page from assistive tech, so read the trigger by its part.
    const raw = page.locator('[data-eris-id="create-project"] [data-part="trigger"]');
    await expect(raw).toHaveAttribute("aria-expanded", "false");
    await open.click();

    const dialog = page.getByRole("dialog", { name: "Create project" });
    await expect(dialog).toBeVisible();
    await expect(raw).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("nav")).toHaveAttribute("aria-hidden", "true");
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(dialog).toHaveAccessibleDescription("Deploy your new project in one click.");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
  });

  test("works from the keyboard and traps focus in both directions", async ({ page }) => {
    const open = trigger(page, "Create project");
    await open.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Create project" });
    await expect(dialog).toBeVisible();

    const nameInput = dialog.getByPlaceholder("Name of your project");
    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    const deploy = dialog.getByRole("button", { name: "Deploy", exact: true });

    await expect(nameInput).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(deploy).toBeFocused();
    // Wraps from last focusable element back to first.
    await page.keyboard.press("Tab");
    await expect(nameInput).toBeFocused();
    // Wraps from first focusable element back to last with Shift+Tab.
    await page.keyboard.press("Shift+Tab");
    await expect(deploy).toBeFocused();
  });

  for (const change of ["removed", "hidden", "disabled"] as const) {
    test(`moves focus to main when the trigger is ${change} before close`, async ({ page }) => {
      const raw = page.locator('[data-eris-id="create-project"] [data-part="trigger"]');
      await raw.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Create project" });
      await expect(dialog).toBeVisible();

      await raw.evaluate((el: HTMLButtonElement, change) => {
        if (change === "removed") el.remove();
        if (change === "hidden") el.style.display = "none";
        if (change === "disabled") el.disabled = true;
      }, change);

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      const main = page.locator("main");
      await expect(main).toBeFocused();

      // main is only focusable for that landing.
      await page.keyboard.press("Tab");
      await expect(main).not.toBeFocused();
      await expect(main).not.toHaveAttribute("tabindex");
    });
  }

  test("finalFocus sends focus to the chosen element on close", async ({ page }) => {
    await trigger(page, "Archive project").click();
    const dialog = page.getByRole("dialog", { name: "Archive this project?" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("#projects-heading")).toBeFocused();
  });

  test("finalFocus still applies when the dialog closes in the frame it opened", async ({ page }) => {
    const raw = page.locator('[data-eris-id="archive-project"] [data-part="trigger"]');
    await raw.evaluate(async (el: HTMLButtonElement) => {
      el.focus();
      el.click();
      // One task later the dialog is open but its focus trap has not started.
      await new Promise((resolve) => setTimeout(resolve, 0));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await expect(raw).toHaveAttribute("data-state", "closed");
    await expect(page.locator("#projects-heading")).toBeFocused();
  });

  test("falls back to the trigger when finalFocus matches nothing", async ({ page }) => {
    await page.locator("#projects-heading").evaluate((el) => el.remove());
    await trigger(page, "Archive project").click();
    const dialog = page.getByRole("dialog", { name: "Archive this project?" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger(page, "Archive project")).toBeFocused();
  });

  test("closes on outside click, but an alertdialog does not by default", async ({ page }) => {
    await trigger(page, "Create project").click();
    const dialog = page.getByRole("dialog", { name: "Create project" });
    await expect(dialog).toBeVisible();
    // Outside clicks only count once the dialog has taken focus.
    await expect(dialog.getByPlaceholder("Name of your project")).toBeFocused();
    await page.mouse.click(10, 10);
    await expect(dialog).toBeHidden();

    // #delete-project only sets role="alertdialog" without closeOnInteractOutside.
    await trigger(page, "Delete project").click();
    const alert = page.getByRole("alertdialog", { name: "Delete this project?" });
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAccessibleDescription("This removes every deployment. It cannot be undone.");
    await expect(alert.getByRole("button", { name: "Keep it" })).toBeFocused();
    await page.mouse.click(10, 10);
    await expect(alert).toBeVisible();
    await alert.getByRole("button", { name: "Keep it" }).click();
    await expect(alert).toBeHidden();
  });

  test("alertdialog focuses the least destructive button even when it is not first in the DOM", async ({
    page,
  }) => {
    await trigger(page, "Revoke token").click();
    const alert = page.getByRole("alertdialog", { name: "Revoke this token?" });
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAccessibleDescription("Requests using this token will fail immediately.");
    // "Revoke" comes before "Keep token" in the DOM, but "Keep token" has initialFocus.
    await expect(alert.getByRole("button", { name: "Keep token" })).toBeFocused();
    await alert.getByRole("button", { name: "Keep token" }).click();
    await expect(alert).toBeHidden();
  });

  test("closeOnEscape controls whether Escape closes the dialog", async ({ page }) => {
    // Default (closeOnEscape=true) closes alertdialog on Escape.
    await trigger(page, "Delete project").click();
    const deletable = page.getByRole("alertdialog", { name: "Delete this project?" });
    await expect(deletable).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(deletable).toBeHidden();

    // closeOnEscape={false} keeps it open on Escape.
    await trigger(page, "Revoke token").click();
    const locked = page.getByRole("alertdialog", { name: "Revoke this token?" });
    await expect(locked).toBeVisible();
    await expect(locked.getByRole("button", { name: "Keep token" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(locked).toBeVisible();
    await locked.getByRole("button", { name: "Keep token" }).click();
    await expect(locked).toBeHidden();
  });

  test("initialFocus selector focuses a static element in a standard dialog and ignores targets outside", async ({
    page,
  }) => {
    await trigger(page, "Review terms").click();
    const dialog = page.getByRole("dialog", { name: "Terms of service" });
    await expect(dialog).toBeVisible();
    await expect(page.locator("#terms-intro")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger(page, "Review terms")).toBeFocused();

    // A selector matching only an element outside the dialog must not steal focus out of the modal.
    await page
      .locator('[data-eris-id="terms-dialog"]')
      .evaluate((el: HTMLElement) => (el.dataset.initialFocus = "#projects-heading"));
    await trigger(page, "Review terms").click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("multiple close buttons and multiple triggers each have unique ids", async ({ page }) => {
    // Zag's getCloseTriggerProps sets data-part="close-trigger" on mount.
    const closeIds = await page
      .locator('[data-eris-id="delete-project"] [data-part="close-trigger"]')
      .evaluateAll((els) => els.map((el) => el.id));
    expect(closeIds).toHaveLength(2);
    expect(new Set(closeIds).size).toBe(2);
    expect(closeIds.every(Boolean)).toBe(true);

    const triggerIds = await page
      .locator('[data-eris-id="terms-dialog"] [data-part="trigger"]')
      .evaluateAll((els) => els.map((el) => el.id));
    expect(triggerIds).toHaveLength(2);
    expect(new Set(triggerIds).size).toBe(2);
    expect(triggerIds.every(Boolean)).toBe(true);

    // Opening from the second trigger returns focus to the second trigger.
    await trigger(page, "Terms summary").click();
    const dialog = page.getByRole("dialog", { name: "Terms of service" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger(page, "Terms summary")).toBeFocused();
  });

  test("locks page scroll while open", async ({ page }) => {
    await trigger(page, "Create project").click();
    await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
    await page.keyboard.press("Escape");
    await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  });

  test("a dialog taller than the screen scrolls to both ends", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await page.locator('[data-eris-id="create-project"] [data-part="content"]').evaluate((el) => {
      const filler = document.createElement("div");
      filler.style.cssText = "height: 1200px; flex: none";
      el.insertBefore(filler, el.lastElementChild);
    });
    await trigger(page, "Create project").click();
    const dialog = page.getByRole("dialog", { name: "Create project" });
    expect((await settled(dialog)).y).toBeGreaterThanOrEqual(0);

    // The wheel works over the panel and over the space beside it.
    const deploy = dialog.getByRole("button", { name: "Deploy", exact: true });
    await expect(deploy).not.toBeInViewport();
    await page.mouse.move(195, 250);
    await page.mouse.wheel(0, 3000);
    await expect(deploy).toBeInViewport({ ratio: 1 });
    await page.mouse.move(5, 250);
    await page.mouse.wheel(0, -3000);
    await expect(dialog.getByRole("heading", { name: "Create project" })).toBeInViewport({ ratio: 1 });

    await page.mouse.click(5, 250);
    await expect(dialog).toBeHidden();
  });

  test("remounts cleanly across view transitions", async ({ page }) => {
    await page.getByRole("link", { name: "Second page" }).click();
    await expect(page).toHaveURL(/\/second/);
    await trigger(page, "Open on page two").click();
    await expect(page.getByRole("dialog", { name: "Still works" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("link", { name: "Dialog", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await trigger(page, "Create project").click();
    await expect(page.getByRole("dialog", { name: "Create project" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger(page, "Create project")).toBeFocused();
  });

  test("has no serious accessibility violations when dialog is open", async ({ page }) => {
    await trigger(page, "Create project").click();
    const dialog = page.getByRole("dialog", { name: "Create project" });
    await settled(dialog);
    await expectNoSeriousViolations(page);
  });

  test("has no serious accessibility violations when alertdialog is open", async ({ page }) => {
    await trigger(page, "Delete project").click();
    const alert = page.getByRole("alertdialog", { name: "Delete this project?" });
    await settled(alert);
    await expectNoSeriousViolations(page);
  });
});
