import { expect, test } from "@playwright/test";
import {
  capturePageErrors,
  expectNoSeriousA11yIssues,
  expectNoSeriousA11yIssuesInBothThemes,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  // Mid-month, so the previous month is always in the past and the 20th is always ahead.
  await page.clock.setFixedTime(new Date("2027-03-15T12:00:00"));
});

test("the home page form books a room with only the keyboard", async ({ page }) => {
  const errors = capturePageErrors(page);
  await page.goto("/");
  const form = page.getByRole("form", { name: "Book a meeting room" });

  await form.getByRole("combobox", { name: "Room" }).focus();
  await page.keyboard.type("ced");
  await expect(page.getByRole("option", { name: "Cedar" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(form.locator('input[name="room"]')).toHaveValue("cedar");
  // The list hands focus back to the input as it closes, so a Tab sent before that would be undone.
  await expect(page.getByRole("option", { name: "Cedar" })).toBeHidden();

  await page.keyboard.press("Tab");
  const date = form.getByRole("button", { name: /^Date/ });
  await expect(date).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(form.getByRole("grid")).toBeVisible();
  // Axe reads faded colours as low contrast, so let the calendar finish opening.
  await form
    .getByRole("dialog")
    .evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
  await expectNoSeriousA11yIssues(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(date).toBeFocused();
  await expect(form.locator('input[name="date"]')).toHaveValue("2027-03-16");

  await form.getByRole("button", { name: "Book room" }).focus();
  await page.keyboard.press("Enter");
  const toast = page.locator('[data-eris="toast"] [data-part="root"][data-state="open"]');
  await expect(toast).toContainText("Cedar is booked");
  await expect(toast).toContainText("Tuesday, March 16 at 10:00.");
  await expect(page).toHaveURL("/");
  expect(errors).toEqual([]);
});

test("the home page form explains a missing room, a missing date and a past date", async ({ page }) => {
  await page.goto("/docs/");
  await page.locator("header").getByRole("link", { name: "Eris UI home" }).click();
  const form = page.getByRole("form", { name: "Book a meeting room" });
  const submit = form.getByRole("button", { name: "Book room" });
  const room = form.getByRole("combobox", { name: "Room" });
  const date = form.getByRole("button", { name: /^Date/ });
  const toast = page.locator('[data-eris="toast"] [data-part="root"][data-state="open"]');

  await expect(form.locator('[data-eris="combobox"]')).toHaveAttribute("data-ready", "");
  await submit.click();
  await expect(room).toBeFocused();

  await room.fill("Atlas");
  await page.getByRole("option", { name: "Atlas" }).click();
  await submit.click();
  await expect(date).toBeFocused();
  await expect(date).toHaveAccessibleDescription("Choose a date.");
  await expect(form.getByText("Choose a date.", { exact: true })).toBeVisible();

  await date.click();
  await form.getByRole("button", { name: /previous/i }).click();
  await form.getByRole("grid").getByRole("button").filter({ hasText: /^10$/ }).click();
  await expect(date).toHaveAccessibleDescription("Today or later");
  await expect(form.getByText("Today or later")).toBeHidden();
  await submit.click();
  await expect(date).toHaveAccessibleDescription("That date has passed. Choose today or later.");
  await expect(toast).toHaveCount(0);

  // Today itself is allowed.
  await date.click();
  await form.getByRole("button", { name: /next/i }).click();
  await form.getByRole("grid").getByRole("button").filter({ hasText: /^15$/ }).click();
  await submit.click();
  await expect(toast).toContainText("Atlas is booked");
});

test("the home page shows working components from across the library", async ({ page }) => {
  await page.goto("/");
  const showcase = page.getByRole("region", { name: "Component examples" });
  for (const name of [
    "accordion",
    "checkbox",
    "combobox",
    "date-picker",
    "dialog",
    "heatmap",
    "menu",
    "popover",
    "radio-group",
    "select",
    "snippet",
    "switch",
    "tabs",
    "tooltip",
  ])
    await expect(showcase.locator(`[data-eris="${name}"]`).first()).toBeVisible();
  await expect(showcase.getByRole("textbox", { name: "Email", exact: true })).toBeVisible();
  await expect(showcase.getByRole("textbox", { name: "Message" })).toBeVisible();
  await expect(showcase.getByRole("group", { name: "Export" })).toBeVisible();
  await expect(showcase.locator("kbd").first()).toBeVisible();
});

test("the fade at the end of the home page cards lifts for keyboard users", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const fade = () => page.locator(".showcase").evaluate((el) => getComputedStyle(el, "::after").opacity);
  expect(await fade()).toBe("1");
  await page.getByRole("button", { name: "Delete project" }).focus();
  await expect.poll(fade).toBe("0");
});

for (const width of [320, 768, 1440, 1920]) {
  test(`the home page fits ${width}px and has no serious a11y issues in either theme`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expectNoSeriousA11yIssuesInBothThemes(page);
  });
}
