import { expect, test } from "@playwright/test";
import { erisRoot, expectNoSeriousViolations } from "./helpers";

test.describe("Textarea", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/textarea");
  });

  test("is a multi-line text box named by its label, starting with its value", async ({ page }) => {
    const box = page.getByRole("textbox", { name: "Message" });
    await expect(box).toHaveJSProperty("tagName", "TEXTAREA");
    await expect(box).toHaveValue("Hello");
    await expect(box).toHaveAttribute("name", "message");
    await page.getByText("Message", { exact: true }).click();
    await expect(box).toBeFocused();
  });

  test("reads your aria-describedby, then the description, then the error", async ({ page }) => {
    const box = page.getByRole("textbox", { name: "Bio" });
    await expect(box).toHaveAccessibleDescription(
      "Markdown is not supported. Shown on your profile. Keep it under 160 characters.",
    );
    await expect(box).toHaveAttribute("aria-invalid", "true");
    await expect(erisRoot(page, "error")).toHaveAttribute("data-invalid", "");
  });

  test("readOnly keeps the value focusable but unchangeable", async ({ page }) => {
    const box = page.getByRole("textbox", { name: "Notes" });
    await box.focus();
    await page.keyboard.type("x");
    await expect(box).toHaveValue("Locked");
  });

  test("a native validation failure turns the border red only after the user tries", async ({ page }) => {
    const box = page.getByRole("textbox", { name: "Feedback" });
    const border = () => box.evaluate((el) => getComputedStyle(el).borderTopColor);
    const normal = await border();
    await page.getByRole("button", { name: "Send" }).click();
    await expect(box).toBeFocused();
    await expect.poll(border).not.toBe(normal);
    await box.fill("Great work");
    await expect.poll(border).toBe(normal);
  });

  test("a Dialog around a textarea keeps its hands off the textarea's description", async ({ page }) => {
    await page.getByRole("button", { name: "Leave a note" }).click();
    const dialog = page.getByRole("dialog", { name: "Leave a note" });
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toHaveAccessibleDescription(/Only your team/);
    await expect(page.getByRole("textbox", { name: "Note", exact: true })).toHaveAccessibleDescription(
      "Only your team can see it.",
    );
  });

  test("has no serious accessibility violations", async ({ page }) => {
    await expectNoSeriousViolations(page);
  });
});

test.describe("Textarea with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("keeps its name, description and error", async ({ page }) => {
    await page.goto("/textarea");
    await expect(page.getByRole("textbox", { name: "Bio" })).toHaveAccessibleDescription(
      "Markdown is not supported. Shown on your profile. Keep it under 160 characters.",
    );
  });
});
