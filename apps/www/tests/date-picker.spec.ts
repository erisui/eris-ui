import { expect, test } from "@playwright/test";
import { capturePageErrors, expectNoSeriousA11yIssues } from "./helpers";

test("the Date Picker demo selects a day above the install tabs", async ({ page }) => {
  const errors = capturePageErrors(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/docs/components/date-picker/");
  const demo = page.locator('[data-eris-id="demo-date-picker-basic"]');
  const trigger = demo.getByRole("button", { name: /^Departure/ });
  await trigger.click();
  const grid = demo.getByRole("grid");
  await expect(grid).toBeInViewport({ ratio: 1 });
  await expectNoSeriousA11yIssues(page);
  await grid.getByRole("button").filter({ hasText: /^25$/ }).click();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText(/\/25\//);
  await demo.getByRole("tab", { name: "Code" }).click();
  await expect(demo.getByRole("tabpanel")).toContainText(
    'import DatePicker from "@/components/ui/date-picker/DatePicker.astro"',
  );
  expect(errors).toEqual([]);
});

test("the form example displays the submitted date and resets", async ({ page }) => {
  await page.goto("/docs/components/date-picker/");
  const form = page.locator("#trip-dates");
  await form.getByRole("button", { name: /^Departure/ }).click();
  await form.getByRole("grid").getByRole("button").filter({ hasText: /^29$/ }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.locator("output")).toHaveText("departure=2028-02-29");
  await form.getByRole("button", { name: "Reset" }).click();
  await expect(form.getByRole("button", { name: /^Departure/ })).toHaveText("02/28/2028");
});

test("starts a fresh range after dismissing an unfinished selection", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/docs/components/date-picker/");
  const demo = page.locator('[data-eris-id="demo-date-picker-range"]');
  const trigger = demo.getByRole("button", { name: /^Trip dates/ });
  await demo.getByRole("button", { name: "Clear Trip dates" }).click();
  await trigger.click();
  const day = demo.getByRole("grid").getByRole("button").filter({ hasText: /^12$/ });
  await day.click();
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveText("Choose a date range");
  await trigger.click();
  await day.click();
  await expect(demo.getByRole("status")).toHaveText("Choose an end date");
  await day.click();
  await expect(trigger).toHaveText(/^(\d{2}\/12\/\d{4}) to \1$/);
});

test("keeps the 10th through the 20th highlighted in one calendar until Done", async ({ page }) => {
  await page.goto("/docs/components/date-picker/");
  const demo = page.locator('[data-eris-id="demo-date-picker-range"]');
  const trigger = demo.getByRole("button", { name: /^Trip dates/ });
  await trigger.click();
  const grid = demo.getByRole("grid");
  const day = (n: number) => grid.getByRole("button").filter({ hasText: new RegExp(`^${n}$`) });
  await day(10).click();
  const done = demo.getByRole("button", { name: "Done" });
  await expect(done).toBeDisabled();
  await day(20).click();
  await expect(grid).toBeVisible();
  await expect(grid.getByRole("gridcell", { selected: true })).toHaveCount(11);
  await expect(demo.getByRole("status")).toHaveText("02/10/2028 to 02/20/2028");
  for (let i = 10; i <= 20; i++)
    await expect(day(i).locator("..")).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await done.click();
  await expect(grid).toBeHidden();
  await expect(trigger).toBeFocused();
});
