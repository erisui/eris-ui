import { expect, test } from "@playwright/test";
import { erisRoot, expectNoSeriousViolations } from "./helpers";

test.describe("Input", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/input");
  });

  test("is a text box named by its label", async ({ page }) => {
    const box = page.getByRole("textbox", { name: "Name", exact: true });
    await expect(box).toHaveAttribute("name", "name");
    await page.getByText("Name", { exact: true }).click();
    await expect(box).toBeFocused();
  });

  test("the description is the box's accessible description", async ({ page }) => {
    const box = page.getByRole("textbox", { name: "Username" });
    await expect(box).toHaveAccessibleDescription("Letters and numbers only.");
    await expect(page.getByRole("textbox", { name: "Name", exact: true })).not.toHaveAttribute(
      "aria-describedby",
    );
  });

  test("an error marks the box invalid and is read after the description", async ({ page }) => {
    const box = page.getByRole("textbox", { name: "Email", exact: true });
    await expect(box).toHaveAttribute("aria-invalid", "true");
    await expect(box).toHaveAccessibleDescription(
      "We send the receipt here. Enter an email address like name@example.com.",
    );
    await expect(page.getByText("Enter an email address like name@example.com.")).toBeVisible();
    await expect(erisRoot(page, "error")).toHaveAttribute("data-invalid", "");
    await expect(page.getByRole("textbox", { name: "Username" })).not.toHaveAttribute("aria-invalid");
  });

  test("readOnly keeps the value focusable but unchangeable", async ({ page }) => {
    const box = page.getByRole("textbox", { name: "Team" });
    await expect(box).toHaveAttribute("readonly", "");
    await box.focus();
    await page.keyboard.type("x");
    await expect(box).toHaveValue("Eris");
  });

  test("an aria-describedby you pass is kept alongside the description", async ({ page }) => {
    await expect(page.getByRole("textbox", { name: "Workspace" })).toHaveAccessibleDescription(
      "Ask an admin to change it. Shown in the URL.",
    );
  });

  test("a native validation failure turns the border red only after the user tries", async ({ page }) => {
    const box = page.getByRole("textbox", { name: "Work email" });
    const border = () => box.evaluate((el) => getComputedStyle(el).borderTopColor);
    const normal = await border();
    await page.getByRole("button", { name: "Sign up" }).click();
    await expect(box).toBeFocused();
    expect(await box.evaluate((el) => (el as HTMLInputElement).validity.valueMissing)).toBe(true);
    await expect.poll(border).not.toBe(normal);
    await box.fill("name@example.com");
    await expect.poll(border).toBe(normal);
  });

  test("a Dialog around an input keeps its hands off the input's description", async ({ page }) => {
    await page.getByRole("button", { name: "Rename project" }).click();
    const dialog = page.getByRole("dialog", { name: "Rename project" });
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toHaveAttribute("aria-describedby", "in-dialog-description");
    await expect(page.getByRole("textbox", { name: "Project name" })).toHaveAccessibleDescription(
      "Shown in the sidebar.",
    );
  });

  test("has no serious accessibility violations", async ({ page }) => {
    await expectNoSeriousViolations(page);
  });
});

test.describe("Input with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("keeps its name, description, error and native validation", async ({ page }) => {
    await page.goto("/input");
    await expect(page.getByRole("textbox", { name: "Email", exact: true })).toHaveAccessibleDescription(
      "We send the receipt here. Enter an email address like name@example.com.",
    );
    await page.getByRole("button", { name: "Sign up" }).click();
    await expect(page).toHaveURL(/\/input$/);
    await expect(page.getByRole("textbox", { name: "Work email" })).toBeFocused();
  });
});
