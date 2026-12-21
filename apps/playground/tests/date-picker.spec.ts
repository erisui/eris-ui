import { expect, test } from "@playwright/test";
import { erisRoot, expectNoSeriousViolations, leaveAndReturn, settled } from "./helpers";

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
  for (const [key, value, month] of [
    ["ArrowUp", "21"],
    ["ArrowLeft", "20"],
    ["ArrowDown", "27"],
    ["Home", "1"],
    ["End", "29"],
    ["PageDown", "29", "March 2028"],
    ["PageUp", "29", "February 2028"],
    ["Shift+PageDown", "28", "February 2029"],
    ["Shift+PageUp", "28", "February 2028"],
  ] as const) {
    await page.keyboard.press(key);
    if (month) await expect(page.getByRole("grid")).toHaveAccessibleName(month);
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
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(trigger).toHaveText("02/28/2028");
  await expect(other).toHaveText("Choose a date");
  await expect
    .poll(() =>
      page.locator("form#trip").evaluate((form: HTMLFormElement) => Object.fromEntries(new FormData(form))),
    )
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
  await settled(page.getByRole("dialog"));
  await expectNoSeriousViolations(page);
});

test("respects a cancelled reset and only emits changes for user edits", async ({ page }) => {
  const form = page.locator("form#trip");
  await form.evaluate((el) => {
    el.addEventListener("change", () => {
      el.dataset.changes = String(Number(el.dataset.changes ?? 0) + 1);
    });
    el.addEventListener("reset", (event) => event.preventDefault(), { once: true });
  });
  const basic = erisRoot(page, "basic");
  await basic.getByRole("button", { name: /Clear/ }).click();
  const reset = page.getByRole("button", { name: "Reset", exact: true });
  await reset.click();
  const trigger = basic.getByRole("button", { name: /^Departure/ });
  await expect(trigger).toHaveText("Choose a date");
  await reset.click();
  await expect(trigger).toHaveText("02/28/2028");
  await expect(form).toHaveAttribute("data-changes", "1");
});

test("selects a range across months with the keyboard and submits both dates", async ({ page }) => {
  const picker = erisRoot(page, "range");
  const trigger = picker.getByRole("button", { name: /^Stay/ });
  await trigger.press("Enter");
  const day = picker.getByRole("grid").locator("button:focus");
  await expect(day).toHaveText("27");
  await page.keyboard.press("ArrowRight");
  await expect(day).toHaveText("28");
  await page.keyboard.press("Space");
  await expect(picker.getByRole("status")).toHaveText("Choose an end date");
  await expect(day).toHaveText("29");
  await page.keyboard.press("ArrowRight");
  await expect(day).toHaveText("1");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(picker.getByRole("button", { name: "Done" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("02/28/2028 to 03/01/2028");
  await page.getByRole("button", { name: "Book stay" }).click();
  await expect(page).toHaveURL(/\?arrival=2028-02-28&checkout=2028-03-01$/);
});

test("previews a range, cancels, sorts reverse clicks, clears and resets", async ({ page }) => {
  const picker = erisRoot(page, "range");
  const trigger = picker.getByRole("button", { name: /^Stay/ });
  const day = (n: number) =>
    picker
      .getByRole("grid")
      .getByRole("button")
      .filter({ hasText: new RegExp(`^${n}$`) });
  const values = () =>
    page.locator("form#stay").evaluate((form: HTMLFormElement) => Object.fromEntries(new FormData(form)));
  await trigger.click();
  await day(20).click();
  await day(15).hover();
  await expect(day(17).locator("..")).toHaveAttribute("aria-selected", "true");
  await expect(day(17).locator("..")).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect(await values()).toEqual({ arrival: "2028-02-27", checkout: "2028-02-29" });
  await expectNoSeriousViolations(page);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("02/27/2028 to 02/29/2028");
  await trigger.click();
  await day(20).click();
  await day(15).click();
  await expect(trigger).toHaveText("02/15/2028 to 02/20/2028");
  expect(await values()).toEqual({ arrival: "2028-02-15", checkout: "2028-02-20" });
  await picker.getByRole("button", { name: "Done" }).click();
  await picker.getByRole("button", { name: "Clear Stay" }).click();
  await expect(trigger).toHaveText("Choose a date range");
  expect(await values()).toEqual({ arrival: "", checkout: "" });
  await page.getByRole("button", { name: "Reset stay" }).click();
  await expect(trigger).toHaveText("02/27/2028 to 02/29/2028");
  expect(await values()).toEqual({ arrival: "2028-02-27", checkout: "2028-02-29" });
});

test("restarts a range by click and continues from that day by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  const picker = erisRoot(page, "range");
  const trigger = picker.getByRole("button", { name: /^Stay/ });
  await trigger.click();
  const dialog = picker.getByRole("dialog");
  await expect(dialog).toBeInViewport({ ratio: 1 });
  const days = dialog.getByRole("grid").getByRole("button");
  await days.filter({ hasText: /^10$/ }).click();
  await page.keyboard.press("ArrowRight");
  await expect(dialog.locator("button:focus")).toHaveText("11");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await days.filter({ hasText: /^15$/ }).hover();
  await expect(dialog.getByRole("gridcell", { selected: true })).toHaveCount(3);
  await page.keyboard.press("Escape");
  await picker.getByRole("button", { name: "Clear Stay" }).click();
  const values = await page.locator("form#stay").evaluate((form: HTMLFormElement) => {
    form.reset();
    return Object.fromEntries(new FormData(form));
  });
  expect(values).toEqual({ arrival: "2028-02-27", checkout: "2028-02-29" });
});

test("jumps to a birth year and month and submits a leap day", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 4, 15, 12));
  await page.reload();
  const picker = erisRoot(page, "dob");
  const trigger = picker.getByRole("button", { name: /^Date of birth/ });
  await trigger.click();
  const year = picker.getByRole("combobox", { name: /year/i });
  const month = picker.getByRole("combobox", { name: /month/i });
  await expect(year.locator("option").first()).toHaveText("2026");
  await expect(month.locator('option[value="6"]')).toBeDisabled();
  await expect(picker.getByRole("grid").getByRole("button").filter({ hasText: /^16$/ })).toBeDisabled();
  await year.selectOption("2000");
  await expect(month.locator('option[value="6"]')).toBeEnabled();
  await month.selectOption("2");
  const grid = picker.getByRole("grid", { name: "February 2000" });
  await expect(grid).toBeVisible();
  await settled(picker.getByRole("dialog"));
  await expectNoSeriousViolations(page);
  await grid.getByRole("button").filter({ hasText: /^29$/ }).click();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("02/29/2000");
  await page.getByRole("button", { name: "Save birthday" }).click();
  await expect(page).toHaveURL(/\?birthday=2000-02-29$/);
});

test("clears a partial range on close without recursing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const picker = erisRoot(page, "range");
  const trigger = picker.getByRole("button", { name: /^Stay/ });
  const days = picker.getByRole("grid").getByRole("button");
  await trigger.click();
  await days.filter({ hasText: /^10$/ }).click();
  // Leave only a single valid date in the hidden fields to trigger the partial-range restore path.
  await picker.locator('[data-part="hidden-input"]').evaluateAll((inputs) => {
    (inputs[0] as HTMLInputElement).value = "2028-02-27";
    (inputs[1] as HTMLInputElement).value = "";
  });
  await page.keyboard.press("Escape");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toHaveText("Choose a date range");
  await expect
    .poll(() =>
      picker
        .locator('[data-part="hidden-input"]')
        .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value)),
    )
    .toEqual(["", ""]);
  expect(errors).toEqual([]);
});

test("ignores malformed hidden input values on mount and reset", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.route("**/date-picker", async (route) => {
    const response = await route.fetch();
    const html = (await response.text())
      .replace('value="2028-02-28"', 'value="not-a-date"')
      .replace('value="2028-02-29"', 'value="also-bad"');
    await route.fulfill({ response, body: html });
  });

  await page.goto("/date-picker");
  const basic = erisRoot(page, "basic");
  const range = erisRoot(page, "range");
  await expect(basic).toHaveAttribute("data-ready", "");
  await expect(range).toHaveAttribute("data-ready", "");
  await expect(basic.getByRole("button", { name: /^Departure/ })).toHaveText("Choose a date");
  await expect(range.getByRole("button", { name: /^Stay/ })).toHaveText("Choose a date range");

  await page.locator("form#trip").evaluate((form: HTMLFormElement) => form.reset());
  await page.locator("form#stay").evaluate((form: HTMLFormElement) => form.reset());
  await expect(basic.getByRole("button", { name: /^Departure/ })).toHaveText("Choose a date");
  await expect(range.getByRole("button", { name: /^Stay/ })).toHaveText("Choose a date range");
  expect(errors).toEqual([]);
});

test("skips rewriting weekday headers and unchanged day labels while hovering days", async ({ page }) => {
  const picker = erisRoot(page, "range");
  await picker.getByRole("button", { name: /^Stay/ }).click();
  const grid = picker.getByRole("grid");
  await expect(grid).toBeVisible();

  await grid.evaluate((el) => {
    const win = window as typeof window & { __dpMutations?: number };
    win.__dpMutations = 0;
    const obs = new MutationObserver((records) => {
      win.__dpMutations = (win.__dpMutations ?? 0) + records.length;
    });
    for (const th of el.querySelectorAll("th")) {
      obs.observe(th, { childList: true, characterData: true, attributes: true, subtree: true });
    }
    for (const btn of el.querySelectorAll("td button")) {
      obs.observe(btn, { childList: true, characterData: true, subtree: true });
    }
  });

  const day = (n: number) => grid.getByRole("button").filter({ hasText: new RegExp(`^${n}$`) });
  await day(20).click();
  await day(15).hover();
  await expect(day(17).locator("..")).toHaveAttribute("aria-selected", "true");
  await day(17).hover();
  await day(18).hover();
  await expect(day(19).locator("..")).toHaveAttribute("aria-selected", "true");

  const mutations = await page.evaluate(
    () => (window as typeof window & { __dpMutations?: number }).__dpMutations ?? -1,
  );
  expect(mutations).toBe(0);
});

test("forwards invalid, readOnly, required, placement, and gutter props", async ({ page }) => {
  const invalid = erisRoot(page, "invalid-only");
  await expect(invalid).toHaveAttribute("data-invalid-field", "true");
  await expect(invalid.locator('[data-part="trigger"]')).toHaveAttribute("aria-invalid", "true");
  await expect(invalid.locator('[data-part="control"]')).toHaveAttribute("data-invalid", "");

  const readOnly = erisRoot(page, "readonly");
  await expect(readOnly).toHaveAttribute("data-read-only", "true");
  await expect(readOnly).toHaveAttribute("data-readonly", "");
  await expect(readOnly.locator('[data-part="clear-trigger"]')).toBeHidden();
  await readOnly.locator('[data-part="trigger"]').click();
  await expect(readOnly.locator('[data-part="content"]')).toBeHidden();

  const required = erisRoot(page, "required-field");
  await expect(required).toHaveAttribute("data-required", "");
  await expect(required.locator('[data-part="hidden-input"]')).toHaveAttribute("required", "");

  const positioned = erisRoot(page, "positioned");
  await expect(positioned).toHaveAttribute("data-placement", "top-end");
  await expect(positioned).toHaveAttribute("data-gutter", "12");
  const trigger = positioned.locator('[data-part="trigger"]');
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const content = positioned.locator('[data-part="content"]');
  await expect(content).toHaveAttribute("data-state", "open");
  await expect(content).toHaveAttribute("data-placement", "top-end");
  const contentBox = await settled(content);
  const triggerBox = (await trigger.boundingBox())!;
  expect(Math.round(triggerBox.y - (contentBox.y + contentBox.height))).toBe(12);
  expect(Math.round(contentBox.x + contentBox.width)).toBe(Math.round(triggerBox.x + triggerBox.width));

  const linked = erisRoot(page, "linked");
  await expect(linked.locator('[data-part="label"]')).toHaveText("Return");
  await expect(linked.locator('[data-part="error"]')).toHaveText("Choose a return date.");
  await expect(erisRoot(page, "basic").locator('[data-part="description"]')).toHaveText(
    "Choose a travel date.",
  );
});
