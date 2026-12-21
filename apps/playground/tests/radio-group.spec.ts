import { expect, test, type Page } from "@playwright/test";
import { erisRoot, expectNoSeriousViolations, leaveAndReturn } from "./helpers";

const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const group = (page: Page, name: string) => page.getByRole("radiogroup", { name, exact: true });
const item = (page: Page, id: string, value: string) =>
  erisRoot(page, id).locator(`[data-part="item"][data-value="${value}"]`);

test.describe("Radio Group", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/radio-group");
    await expect(erisRoot(page, "basic")).toHaveAttribute("data-ready", "");
  });

  test("is a radiogroup named by its label, with the starting value checked", async ({ page }) => {
    const plan = group(page, "Plan");
    await expect(plan).toHaveAttribute("aria-orientation", "vertical");
    await expect(plan.getByRole("radio")).toHaveCount(3);
    await expect(radio(page, "Pro")).toBeChecked();
    await expect(radio(page, "Free")).not.toBeChecked();
    await expect(item(page, "basic", "pro")).toHaveAttribute("data-state", "checked");
    await expect(item(page, "basic", "free")).toHaveAttribute("data-state", "unchecked");
  });

  test("clicking an option's text or circle checks it and moves the dot", async ({ page }) => {
    const dot = (value: string) => item(page, "basic", value).locator('[data-part="item-control"] > span');
    await expect(dot("pro")).toHaveCSS("opacity", "1");
    await expect(dot("team")).toHaveCSS("opacity", "0");

    await page.getByText("Team", { exact: true }).click();
    await expect(radio(page, "Team")).toBeChecked();
    await expect(radio(page, "Pro")).not.toBeChecked();
    await expect(item(page, "basic", "team")).toHaveAttribute("data-state", "checked");
    await expect(dot("team")).toHaveCSS("opacity", "1");
    await expect(dot("pro")).toHaveCSS("opacity", "0");

    await item(page, "basic", "free").locator('[data-part="item-control"]').click();
    await expect(radio(page, "Free")).toBeChecked();
  });

  test("clicking the group label focuses the checked option", async ({ page }) => {
    await erisRoot(page, "basic").locator('[data-part="label"]').click();
    await expect(radio(page, "Pro")).toBeFocused();
  });

  test("Tab stops once on the checked option, then leaves the group", async ({ page }) => {
    await radio(page, "Pro").focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(radio(page, "Pro")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(radio(page, "Medium")).toBeFocused();
  });

  test("arrow keys move and check the next option, wrapping around", async ({ page }) => {
    await radio(page, "Pro").focus();
    await page.keyboard.press("ArrowDown");
    await expect(radio(page, "Team")).toBeFocused();
    await expect(radio(page, "Team")).toBeChecked();
    await expect(item(page, "basic", "team")).toHaveAttribute("data-state", "checked");
    await page.keyboard.press("ArrowRight");
    await expect(radio(page, "Free")).toBeChecked();
    await page.keyboard.press("ArrowUp");
    await expect(radio(page, "Team")).toBeChecked();
    await page.keyboard.press("ArrowLeft");
    await expect(radio(page, "Pro")).toBeChecked();
    await expect(item(page, "basic", "pro")).toHaveAttribute("data-state", "checked");
    await expect(item(page, "basic", "team")).toHaveAttribute("data-state", "unchecked");
  });

  test("arrow keys skip a disabled option", async ({ page }) => {
    await expect(radio(page, "Tuesday")).toBeDisabled();
    await radio(page, "Monday").focus();
    await page.keyboard.press("Space");
    await expect(radio(page, "Monday")).toBeChecked();
    await page.keyboard.press("ArrowDown");
    await expect(radio(page, "Wednesday")).toBeChecked();
    await expect(radio(page, "Tuesday")).not.toBeChecked();
    await page.keyboard.press("ArrowUp");
    await expect(radio(page, "Monday")).toBeChecked();
    await expect(item(page, "disabled-item", "tue")).toHaveAttribute("data-disabled", "");
    await expect(item(page, "disabled-item", "mon")).not.toHaveAttribute("data-disabled");
  });

  test("keyboard focus shows the ring on the circle", async ({ page }) => {
    await radio(page, "Pro").focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(radio(page, "Pro")).toBeFocused();
    const control = item(page, "basic", "pro").locator('[data-part="item-control"]');
    await expect(control).toHaveCSS("outline-style", "solid");
    await expect(control).toHaveCSS("outline-width", "2px");
    await expect(control).toHaveCSS("outline-color", "rgb(98, 138, 247)");
  });

  test("a horizontal group lays its options out in a row", async ({ page }) => {
    await expect(group(page, "Size")).toHaveAttribute("aria-orientation", "horizontal");
    const small = (await item(page, "horizontal", "s").boundingBox())!;
    const large = (await item(page, "horizontal", "l").boundingBox())!;
    expect(large.y).toBe(small.y);
    expect(large.x).toBeGreaterThan(small.x);
    await radio(page, "Medium").focus();
    await page.keyboard.press("ArrowRight");
    await expect(radio(page, "Large")).toBeChecked();
  });

  test("an option's description is read after its name, not as part of it", async ({ page }) => {
    const express = radio(page, "Express");
    await expect(express).toHaveAccessibleDescription("Arrives the next working day.");
    await page.getByText("Arrives the next working day.").click();
    await expect(express).toBeChecked();
  });

  test("with no visible label, aria-label names the group", async ({ page }) => {
    await expect(group(page, "Sort by")).toBeVisible();
    await expect(erisRoot(page, "no-label")).not.toHaveAttribute("aria-labelledby");
  });

  test("a disabled group cannot be focused or changed", async ({ page }) => {
    const disabled = group(page, "Disabled group");
    await expect(disabled).toHaveAttribute("aria-disabled", "true");
    await expect(radio(page, "Locked on")).toBeDisabled();
    await expect(radio(page, "Locked off")).toBeDisabled();
    await page.getByText("Locked off").click({ force: true });
    await expect(radio(page, "Locked on")).toBeChecked();
    await expect(item(page, "disabled-group", "off")).toHaveAttribute("data-disabled", "");
  });

  test("a read-only group is focusable but clicks, arrows and Space do not change it", async ({ page }) => {
    await expect(group(page, "Billing")).toHaveAttribute("aria-readonly", "true");
    await expect(radio(page, "Yearly")).toBeEnabled();
    await page.getByText("Monthly", { exact: true }).click();
    await expect(radio(page, "Yearly")).toBeChecked();
    await expect(radio(page, "Monthly")).not.toBeChecked();

    await radio(page, "Yearly").focus();
    await expect(radio(page, "Yearly")).toBeFocused();
    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]) {
      await page.keyboard.press(key);
      await expect(radio(page, "Yearly")).toBeChecked();
      await expect(radio(page, "Yearly")).toBeFocused();
    }
    await expect(item(page, "form-billing", "yearly")).toHaveAttribute("data-state", "checked");
    await expect(page.locator("#changes")).toHaveText("");
  });

  test("an invalid group says so on the group and each option", async ({ page }) => {
    await expect(group(page, "Colour")).toHaveAttribute("aria-invalid", "true");
    await expect(radio(page, "Red")).toHaveAttribute("aria-invalid", "true");
    // The error text is drawn in the danger colour, so the circle's border should match it.
    const danger = await page.locator("#with-error-error").evaluate((el) => getComputedStyle(el).color);
    await expect(item(page, "invalid", "red").locator('[data-part="item-control"]')).toHaveCSS(
      "border-color",
      danger,
    );
  });

  test("the hint and error describe the group, and an error marks it invalid", async ({ page }) => {
    const payment = group(page, "Payment");
    await expect(payment).toHaveAccessibleDescription(
      "You can change this later. Choose how you want to pay.",
    );
    await expect(payment).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#with-error-description")).toHaveAttribute("data-part", "description");
    await expect(page.locator("#with-error-error")).toHaveAttribute("data-part", "error");
    await page.getByText("Invoice").click();
    await expect(payment).toHaveAccessibleDescription(
      "You can change this later. Choose how you want to pay.",
    );
  });

  test("your own aria-describedby is read first, then the hint", async ({ page }) => {
    await expect(group(page, "Contact me by")).toHaveAccessibleDescription(
      "We never share your details. Only about your order.",
    );
  });

  test("submits the checked value, including a read-only group, and reset restores the start", async ({
    page,
  }) => {
    const save = page.getByRole("button", { name: "Save" });
    await page.getByText("Europe").click();
    await save.click();
    await expect(page.locator("#submitted")).toHaveText("plan=pro&region=eu&billing=yearly");

    await page.getByText("Team plan").click();
    await save.click();
    await expect(page.locator("#submitted")).toHaveText("plan=team&region=eu&billing=yearly");

    await page.getByRole("button", { name: "Reset" }).click();
    await expect(radio(page, "Pro plan")).toBeChecked();
    await expect(radio(page, "Team plan")).not.toBeChecked();
    await expect(radio(page, "Europe")).not.toBeChecked();
    await expect(item(page, "form-plan", "pro")).toHaveAttribute("data-state", "checked");
    await expect(item(page, "form-plan", "team")).toHaveAttribute("data-state", "unchecked");
    await expect(item(page, "form-region", "eu")).toHaveAttribute("data-state", "unchecked");
  });

  test("a required group stops the form until an option is chosen", async ({ page }) => {
    const save = page.getByRole("button", { name: "Save" });
    await save.click();
    await expect(page.locator("#submitted")).toHaveText("");
    expect(await radio(page, "Europe").evaluate((el) => (el as HTMLInputElement).validity.valueMissing)).toBe(
      true,
    );
    await page.getByText("United States").click();
    await save.click();
    await expect(page.locator("#submitted")).toHaveText("plan=pro&region=us&billing=yearly");
  });

  test("fires one change event per change, from clicks and arrow keys", async ({ page }) => {
    await page.getByText("Team plan").click();
    await expect(page.locator("#changes")).toHaveText("plan=team");
    await page.keyboard.press("ArrowDown");
    await expect(radio(page, "Free plan")).toBeChecked();
    await expect(page.locator("#changes")).toHaveText("plan=team, plan=free");
    await page.getByText("Free plan").click();
    await expect(page.locator("#changes")).toHaveText("plan=team, plan=free");
  });

  test("a group linked to a form by id submits with it and follows its reset", async ({ page }) => {
    await page.getByText("Wrap it").click();
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.locator("#linked-submitted")).toHaveText("wrap=yes");
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(radio(page, "No wrap")).toBeChecked();
    await expect(item(page, "linked", "no")).toHaveAttribute("data-state", "checked");
    await expect(item(page, "linked", "yes")).toHaveAttribute("data-state", "unchecked");
  });

  test("cancelling a linked form reset keeps the selected radio value", async ({ page }) => {
    await page.getByText("Wrap it").click();
    await expect(radio(page, "Wrap it")).toBeChecked();

    await page.locator("#linked-form").evaluate((form) => {
      form.addEventListener("reset", (event) => event.preventDefault());
    });

    await page.getByRole("button", { name: "Clear" }).click();
    await page.evaluate(() => new Promise((resolve) => window.setTimeout(resolve, 0)));

    await expect(radio(page, "Wrap it")).toBeChecked();
    await expect(item(page, "linked", "yes")).toHaveAttribute("data-state", "checked");
    await expect(item(page, "linked", "no")).toHaveAttribute("data-state", "unchecked");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.locator("#linked-submitted")).toHaveText("wrap=yes");
  });

  test("works inside a dialog, which traps focus and leaves the hint to the group", async ({ page }) => {
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Share project" });
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toHaveAccessibleDescription(/Links work/);
    await expect(dialog.getByRole("radiogroup", { name: "Who can see it" })).toHaveAccessibleDescription(
      "Links work for anyone you add.",
    );

    await dialog.getByText("Only me").click();
    await expect(dialog.getByRole("radio", { name: "Only me" })).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("radio", { name: "Only me" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(dialog.getByRole("radio", { name: "My team" })).toBeChecked();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("still works after a view transition", async ({ page }) => {
    await leaveAndReturn(page, "Radio Group", "/radio-group");
    await expect(erisRoot(page, "basic")).toHaveAttribute("data-ready", "");
    await expect(radio(page, "Pro")).toBeChecked();
    await page.getByText("Free", { exact: true }).click();
    await expect(radio(page, "Free")).toBeChecked();
    await expect(item(page, "basic", "free")).toHaveAttribute("data-state", "checked");
    await page.keyboard.press("ArrowDown");
    await expect(radio(page, "Pro")).toBeChecked();
  });

  test("has no serious accessibility violations", async ({ page }) => {
    await expectNoSeriousViolations(page);
  });
});
