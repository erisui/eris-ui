import { expect, test } from "@playwright/test";
import { erisRoot, expectNoSeriousViolations, leaveAndReturn } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.goto("/date-picker");
  await expect(erisRoot(page, "basic")).toHaveAttribute("data-ready", "");
});

for (const timezoneId of ["America/Los_Angeles", "Pacific/Kiritimati"]) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId });
    test("submits one leap day and omits disabled fields", async ({ page }) => {
      const trigger = page.getByRole("button", { name: /^Departure/ });
      await expect(trigger).toHaveAccessibleDescription("Choose a travel date.");
      await expect(page.getByRole("button", { name: /^Booking date/ })).toBeDisabled();
      await trigger.press("Enter");
      const grid = page.getByRole("grid", { name: "February 2028" });
      await expect(grid.locator("button:focus")).toHaveText("28");
      await page.keyboard.press("ArrowRight");
      await expect(grid.locator("button:focus")).toHaveText("29");
      await page.keyboard.press("Enter");
      await expect(trigger).toBeFocused();
      await expect(trigger).toHaveText("02/29/2028");
      await page.getByRole("button", { name: "Submit" }).click();
      await expect(page).toHaveURL(/\?departure=2028-02-29&return=$/);
    });
  });
}

test("moves across weeks, months and years without committing on Escape", async ({ page }) => {
  const trigger = page.getByRole("button", { name: /^Departure/ });
  await trigger.press("Space");
  const day = page.getByRole("grid").locator("button:focus");
  await expect(day).toHaveText("28");
  for (const [key, value] of [
    ["ArrowUp", "21"],
    ["ArrowLeft", "20"],
    ["ArrowDown", "27"],
    ["Home", "1"],
    ["End", "29"],
    ["PageDown", "29"],
    ["PageUp", "29"],
    ["Shift+PageDown", "28"],
    ["Shift+PageUp", "28"],
  ] as const) {
    await page.keyboard.press(key);
    await expect(day).toHaveText(value);
  }
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("02/28/2028");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});

test("clears and resets both wrapped and linked fields", async ({ page }) => {
  const basic = erisRoot(page, "basic");
  const linked = erisRoot(page, "linked");
  await basic.getByRole("button", { name: /Clear/ }).click();
  const trigger = basic.getByRole("button", { name: /^Departure/ });
  await expect(trigger).toHaveText("Choose a date");
  await expect(trigger).toBeFocused();
  const other = linked.getByRole("button", { name: /^Return/ });
  await expect(other).toHaveAccessibleDescription("Choose a return date.");
  await other.click();
  await linked.getByRole("button", { name: /next month/ }).click();
  await linked.getByRole("grid").getByRole("button").filter({ hasText: /^15$/ }).click();
  await expect(other).not.toHaveText("Choose a date");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(trigger).toHaveText("02/28/2028");
  await expect(other).toHaveText("Choose a date");
  await expect
    .poll(() => page.locator("form").evaluate((form) => Object.fromEntries(new FormData(form))))
    .toEqual({ departure: "2028-02-28", return: "" });
});

test("selects with Space after a view transition", async ({ page }) => {
  await leaveAndReturn(page, "Date Picker", "/date-picker");
  const trigger = page.getByRole("button", { name: /^Departure/ });
  await trigger.click();
  await expect(page.getByRole("grid").locator("button:focus")).toHaveText("28");
  await page.keyboard.press("Home");
  await expect(page.getByRole("grid").locator("button:focus")).toHaveText("1");
  await page.keyboard.press("Space");
  await expect(trigger).toHaveText("02/01/2028");
});

test("has no serious accessibility violations closed or open", async ({ page }) => {
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: /^Departure/ }).click();
  await expect(page.getByRole("grid")).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("respects a cancelled reset and only emits changes for user edits", async ({ page }) => {
  const form = page.locator("form");
  await form.evaluate((el) => {
    el.addEventListener("change", () => {
      el.dataset.changes = String(Number(el.dataset.changes ?? 0) + 1);
    });
    el.addEventListener("reset", (event) => event.preventDefault(), { once: true });
  });
  const basic = erisRoot(page, "basic");
  await basic.getByRole("button", { name: /Clear/ }).click();
  const reset = page.getByRole("button", { name: "Reset" });
  await reset.click();
  const trigger = basic.getByRole("button", { name: /^Departure/ });
  await expect(trigger).toHaveText("Choose a date");
  await reset.click();
  await expect(trigger).toHaveText("02/28/2028");
  await expect(form).toHaveAttribute("data-changes", "1");
});
