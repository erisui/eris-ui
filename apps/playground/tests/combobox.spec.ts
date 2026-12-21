import { expect, test, type Page } from "@playwright/test";
import { erisRoot, expectNoSeriousViolations, leaveAndReturn, settled } from "./helpers";

const input = (page: Page, name: string) => page.getByRole("combobox", { name, exact: true });
const list = (page: Page, name: string) => page.getByRole("listbox", { name, exact: true });
const option = (page: Page, name: string) => page.getByRole("option", { name, exact: true });
const highlighted = (page: Page, id: string) => erisRoot(page, id).locator("[data-highlighted][role=option]");
const formValue = (page: Page, id: string) =>
  erisRoot(page, id)
    .locator('input[type="hidden"]')
    .evaluate((el) => (el as HTMLInputElement).value);

/** Open a combobox and wait until its list is visible and has stopped moving. */
async function open(page: Page, name: string, how: "click" | string = "click") {
  if (how === "click") await input(page, name).click();
  else {
    await input(page, name).focus();
    await page.keyboard.press(how);
  }
  await expect(input(page, name)).toBeFocused();
  await settled(list(page, name));
}

test.describe("Combobox", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/combobox");
    await expect(erisRoot(page, "framework")).toHaveAttribute("data-ready", "");
  });

  test("is an editable combobox named by its label, showing the placeholder", async ({ page }) => {
    const framework = input(page, "Framework");
    await expect(framework).toHaveAttribute("placeholder", "Search frameworks");
    await expect(framework).toHaveAttribute("aria-autocomplete", "list");
    await expect(framework).toHaveAttribute("aria-expanded", "false");

    await open(page, "Framework");
    await expect(framework).toHaveAttribute("aria-expanded", "true");
    await expect(list(page, "Framework").getByRole("option")).toHaveCount(5);
    expect(await framework.getAttribute("aria-controls")).toBe(
      await list(page, "Framework").getAttribute("id"),
    );
  });

  test("clicking the label focuses the input without opening", async ({ page }) => {
    await page.getByText("Framework", { exact: true }).click();
    await expect(input(page, "Framework")).toBeFocused();
    await expect(list(page, "Framework")).toBeHidden();
  });

  test("a combobox with no label takes its name from aria-label", async ({ page }) => {
    const sort = input(page, "Sort order");
    await expect(sort).toHaveAttribute("placeholder", "Sort");
    await open(page, "Sort order");
    await option(page, "Descending").click();
    await expect(sort).toHaveValue("Descending");
    expect(await formValue(page, "no-label")).toBe("desc");
  });

  test("clicking the toggle button opens and closes the list while keeping focus on the input", async ({
    page,
  }) => {
    const root = erisRoot(page, "framework");
    const toggle = root.locator('[data-part="trigger"]');
    await toggle.click();
    await expect(list(page, "Framework")).toBeVisible();
    await expect(input(page, "Framework")).toBeFocused();
    await toggle.click();
    await expect(list(page, "Framework")).toBeHidden();
    await expect(input(page, "Framework")).toBeFocused();
  });

  test("clicking an option chooses it, updates the input and hidden value, and closes the list", async ({
    page,
  }) => {
    await open(page, "Framework");
    await option(page, "Remix").click();
    await expect(list(page, "Framework")).toBeHidden();
    await expect(input(page, "Framework")).toHaveValue("Remix");
    await expect(input(page, "Framework")).toBeFocused();
    expect(await formValue(page, "framework")).toBe("remix");
    await expect(page.locator("#changed")).toHaveText("remix");

    await open(page, "Framework");
    await expect(option(page, "Remix")).toHaveAttribute("aria-selected", "true");
    await expect(option(page, "Astro")).toHaveAttribute("aria-selected", "false");
    await expect(option(page, "Remix").locator("svg")).toBeVisible();
    await expect(option(page, "Astro").locator("svg")).toBeHidden();
  });

  test("typing filters options case-insensitively and Enter selects the highlighted match", async ({
    page,
  }) => {
    const framework = input(page, "Framework");
    await framework.focus();
    await page.keyboard.type("sv");
    await expect(list(page, "Framework").getByRole("option")).toHaveCount(1);
    await expect(highlighted(page, "framework")).toHaveText("SvelteKit");

    await page.keyboard.press("Enter");
    await expect(list(page, "Framework")).toBeHidden();
    await expect(framework).toHaveValue("SvelteKit");
    expect(await formValue(page, "framework")).toBe("sveltekit");
    await expect(page.locator("#changed")).toHaveText("sveltekit");

    // Re-opening shows all options again, with the chosen option selected.
    await open(page, "Framework", "ArrowDown");
    await expect(list(page, "Framework").getByRole("option")).toHaveCount(5);
    await expect(option(page, "SvelteKit")).toHaveAttribute("aria-selected", "true");
  });

  test("shows empty results when nothing matches, and restores options on backspace", async ({ page }) => {
    const framework = input(page, "Framework");
    await framework.focus();
    await page.keyboard.type("zzzz");

    const root = erisRoot(page, "framework");
    await expect(root.getByText("No framework found.")).toBeVisible();
    const results = list(page, "Framework").getByRole("option");
    await expect(results).toHaveCount(1);
    await expect(results).toHaveAttribute("aria-disabled", "true");
    await expectNoSeriousViolations(page);

    // Pressing Enter with no matches reverts to the previous value (empty) and closes.
    await page.keyboard.press("Enter");
    await expect(root.locator('[data-part="content"]')).toBeHidden();
    await expect(framework).toHaveValue("");

    // Default fallback empty message when ComboboxEmpty is omitted.
    const country = input(page, "Country");
    await country.focus();
    await page.keyboard.type("zzzz");
    await expect(erisRoot(page, "country").getByText("No results found.")).toBeVisible();
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("nor");
    await expect(erisRoot(page, "country").getByText("No results found.")).toBeHidden();
    await expect(list(page, "Country").getByRole("option")).toHaveCount(1);
    await expect(option(page, "Norway")).toBeVisible();
  });

  test("arrow keys, Home and End move through options and skip disabled ones", async ({ page }) => {
    await open(page, "Framework", "ArrowDown");
    await expect(highlighted(page, "framework")).toHaveText("Astro");
    await page.keyboard.press("ArrowDown");
    await expect(highlighted(page, "framework")).toHaveText("Next.js");
    await page.keyboard.press("ArrowDown");
    await expect(highlighted(page, "framework")).toHaveText("Remix");
    await page.keyboard.press("End");
    await expect(highlighted(page, "framework")).toHaveText("SvelteKit");
    // Without loopFocus, the last option is the end.
    await page.keyboard.press("ArrowDown");
    await expect(highlighted(page, "framework")).toHaveText("SvelteKit");
    await page.keyboard.press("Home");
    await expect(highlighted(page, "framework")).toHaveText("Astro");
    await expect(option(page, "Nuxt")).toHaveAttribute("aria-disabled", "true");
  });

  test("a disabled option cannot be chosen", async ({ page }) => {
    await open(page, "Framework");
    await option(page, "Nuxt").click({ force: true });
    await expect(list(page, "Framework")).toBeVisible();
    await expect(input(page, "Framework")).toHaveValue("");
    expect(await formValue(page, "framework")).toBe("");
  });

  test("Escape and an outside click close the list and restore the chosen value", async ({ page }) => {
    await open(page, "Framework");
    await option(page, "Astro").click();
    await expect(input(page, "Framework")).toHaveValue("Astro");

    await input(page, "Framework").fill("zzzz");
    await expect(erisRoot(page, "framework").getByText("No framework found.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(erisRoot(page, "framework").locator('[data-part="content"]')).toBeHidden();
    await expect(input(page, "Framework")).toHaveValue("Astro");
    expect(await formValue(page, "framework")).toBe("astro");

    await input(page, "Framework").fill("rem");
    await expect(list(page, "Framework")).toBeVisible();
    await page.locator("h1").click();
    await expect(list(page, "Framework")).toBeHidden();
    await expect(input(page, "Framework")).toHaveValue("Astro");
    expect(await formValue(page, "framework")).toBe("astro");
  });

  test("starts on its value, filters groups, wraps with loopFocus, and clears with the clear button", async ({
    page,
  }) => {
    const food = input(page, "Food");
    await expect(food).toHaveValue("Carrot");
    expect(await formValue(page, "food")).toBe("carrot");

    await open(page, "Food");
    await expect(highlighted(page, "food")).toHaveText("Carrot");
    await expect(page.getByRole("group", { name: "Fruit" }).getByRole("option")).toHaveCount(2);
    await expect(page.getByRole("group", { name: "Vegetables" }).getByRole("option")).toHaveCount(2);

    // loopFocus: down from the last option wraps to the first.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(highlighted(page, "food")).toHaveText("Apple");

    // Filtering hides groups with no matching options.
    await food.fill("car");
    await expect(page.getByRole("group", { name: "Fruit" })).toBeHidden();
    await expect(page.getByRole("group", { name: "Vegetables" })).toBeVisible();
    await expect(list(page, "Food").getByRole("option")).toHaveCount(1);

    // Clear button clears both the visible text and hidden form value.
    const clear = erisRoot(page, "food").locator('[data-part="clear-trigger"]');
    await expect(clear).toBeVisible();
    await clear.click();
    await expect(food).toHaveValue("");
    expect(await formValue(page, "food")).toBe("");
    await expect(clear).toBeHidden();
  });

  test("disabled, read-only and invalid comboboxes say so", async ({ page }) => {
    await expect(input(page, "Disabled")).toBeDisabled();
    await expect(input(page, "Disabled")).toHaveValue("Option A");
    await expect(erisRoot(page, "disabled").locator('[data-part="clear-trigger"]')).toBeHidden();

    const ro = input(page, "Read only");
    await expect(ro).toHaveAttribute("readonly", "");
    await expect(ro).toHaveValue("Option A");
    await expect(erisRoot(page, "read-only").locator('[data-part="clear-trigger"]')).toBeHidden();
    await ro.click();
    await expect(list(page, "Read only")).toBeHidden();

    await expect(input(page, "Invalid")).toHaveAttribute("aria-invalid", "true");
  });

  test("the list is as wide as the control, sits below it, and scrolls when long", async ({ page }) => {
    await open(page, "Country");
    const box = await settled(list(page, "Country"));
    const at = (await erisRoot(page, "country").locator('[data-part="control"]').boundingBox())!;
    expect(Math.round(box.width)).toBe(Math.round(at.width));
    expect(Math.round(box.x)).toBe(Math.round(at.x));
    expect(Math.round(box.y - (at.y + at.height))).toBe(6);
    expect(box.height).toBeLessThanOrEqual(320);
    expect(await list(page, "Country").evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

    // The keyboard brings an option that is out of view into view.
    await page.keyboard.press("End");
    await expect(option(page, "Norway")).toBeInViewport();
  });

  test("submits its chosen value, blocks submit while a required one is empty, and resets", async ({
    page,
  }) => {
    const save = page.getByRole("button", { name: "Save" });
    await save.click();
    await expect(page.locator("#submitted")).toHaveText("");

    // Typing unmatched text in a required field still blocks submit.
    await input(page, "Region").fill("zzzz");
    // The open list covers Save, so click away first, as a person would.
    await page.getByRole("heading", { level: 1 }).click();
    await save.click();
    await expect(page.locator("#submitted")).toHaveText("");
    await expect(input(page, "Region")).toHaveValue("");

    await input(page, "Region").fill("eur");
    await page.keyboard.press("Enter");
    await expect(input(page, "Region")).toHaveValue("Europe");

    await open(page, "Plan");
    await option(page, "Team").click();
    await save.click();
    await expect(page.locator("#submitted")).toHaveText("plan=team&region=eu");

    await page.getByRole("button", { name: "Reset" }).click();
    await expect(input(page, "Plan")).toHaveValue("Pro");
    await expect(input(page, "Region")).toHaveValue("");
    // The hidden values reset after all listeners have had a chance to cancel the event.
    await expect.poll(() => formValue(page, "plan")).toBe("pro");
    await expect.poll(() => formValue(page, "region")).toBe("");
  });

  test("a cancelled form reset preserves the selected value", async ({ page }) => {
    await open(page, "Plan");
    await option(page, "Team").click();
    await page.locator("#plan-form").evaluate((form: HTMLFormElement) => {
      form.addEventListener("reset", (event) => event.preventDefault(), { once: true });
    });
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(input(page, "Plan")).toHaveValue("Team");
    expect(await formValue(page, "plan")).toBe("team");
  });

  test("inside a dialog, Escape closes the list first and the dialog second", async ({ page }) => {
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Invite" });
    await expect(dialog).toBeVisible();

    await open(page, "Role");
    await page.keyboard.press("Escape");
    await expect(list(page, "Role")).toBeHidden();
    await expect(dialog).toBeVisible();

    await open(page, "Role");
    await option(page, "Editor").click();
    await expect(input(page, "Role")).toHaveValue("Editor");
    await expect(dialog).toBeVisible();

    // The Combobox owns its description part, so the Dialog does not take it as its own.
    await expect(dialog).not.toHaveAccessibleDescription(/Editors can/);
    await expect(input(page, "Role")).toHaveAccessibleDescription("Editors can change settings.");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("still works after a view transition", async ({ page }) => {
    await leaveAndReturn(page, "Combobox", "/combobox");
    await expect(erisRoot(page, "framework")).toHaveAttribute("data-ready", "");
    await expect(input(page, "Food")).toHaveValue("Carrot");

    await input(page, "Framework").focus();
    await page.keyboard.type("ast");
    await expect(highlighted(page, "framework")).toHaveText("Astro");
    await page.keyboard.press("Enter");
    await expect(input(page, "Framework")).toHaveValue("Astro");
    await expect(page.locator("#changed")).toHaveText("astro");
  });

  test("a description and error are read on the input, and Zag keeps them", async ({ page }) => {
    const billing = input(page, "Billing country");
    const description = "Used for invoices. Choose a billing country.";
    await expect(billing).toHaveAccessibleDescription(description);
    await expect(billing).toHaveAttribute("aria-invalid", "true");

    await billing.click();
    await option(page, "New Zealand").click();
    await expect(billing).toHaveValue("New Zealand");
    await billing.click();
    await page.keyboard.press("Escape");
    await expect(billing).toHaveAccessibleDescription(description);
  });

  test("only rebinds listeners on affected options during highlight moves and skips hidden items", async ({
    page,
  }) => {
    await open(page, "Framework", "ArrowDown");
    await expect(highlighted(page, "framework")).toHaveText("Astro");

    await erisRoot(page, "framework").evaluate((root) => {
      const counts = new Map<Element, number>();
      const win = window as typeof window & { __comboAddCounts?: Record<string, number> };
      win.__comboAddCounts = {};
      for (const el of root.querySelectorAll('[data-part="item"]')) {
        const value = el.getAttribute("data-value") ?? "";
        counts.set(el, 0);
        const orig = el.addEventListener.bind(el);
        el.addEventListener = ((...args: Parameters<HTMLElement["addEventListener"]>) => {
          const next = (counts.get(el) ?? 0) + 1;
          counts.set(el, next);
          win.__comboAddCounts![value] = next;
          return orig(...args);
        }) as typeof el.addEventListener;
      }
    });

    await page.keyboard.press("ArrowDown");
    await expect(highlighted(page, "framework")).toHaveText("Next.js");

    const afterMove = await erisRoot(page, "framework").evaluate((root) => ({
      counts: (window as typeof window & { __comboAddCounts?: Record<string, number> }).__comboAddCounts,
      highlightedTexts: [...root.querySelectorAll('[data-part="item-text"][data-highlighted]')].map((el) =>
        el.textContent?.trim(),
      ),
    }));
    expect(afterMove.counts?.astro ?? 0).toBeGreaterThan(0);
    expect(afterMove.counts?.next ?? 0).toBeGreaterThan(0);
    expect(afterMove.counts?.remix ?? 0).toBe(0);
    expect(afterMove.counts?.sveltekit ?? 0).toBe(0);
    expect(afterMove.highlightedTexts).toEqual(["Next.js"]);

    // Filter down to SvelteKit, reset counts, then clear filter and ensure hidden items come back visible.
    await input(page, "Framework").fill("sv");
    await expect(list(page, "Framework").getByRole("option")).toHaveCount(1);
    await erisRoot(page, "framework").evaluate(() => {
      const win = window as typeof window & { __comboAddCounts?: Record<string, number> };
      win.__comboAddCounts = {};
    });
    await input(page, "Framework").fill("s");
    await expect(list(page, "Framework").getByRole("option")).toHaveCount(3);
    const hiddenCounts = await page.evaluate(
      () => (window as typeof window & { __comboAddCounts?: Record<string, number> }).__comboAddCounts,
    );
    expect(hiddenCounts?.remix ?? 0).toBe(0);
    expect(hiddenCounts?.nuxt ?? 0).toBe(0);
    await input(page, "Framework").fill("");
    await expect(list(page, "Framework").getByRole("option")).toHaveCount(5);
  });

  test("has no serious accessibility violations, closed and open", async ({ page }) => {
    await expectNoSeriousViolations(page);
    await open(page, "Food");
    await expectNoSeriousViolations(page);
  });
});

test.describe("Combobox with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("shows its input, hint and error, linking description only with the script", async ({ page }) => {
    await page.goto("/combobox");
    const root = erisRoot(page, "with-error");
    await expect(root.getByText("Used for invoices.")).toBeVisible();
    await expect(root.getByText("Choose a billing country.")).toBeVisible();
    const field = root.locator('[data-part="input"]');
    await expect(field).toBeVisible();
    await expect(field).not.toHaveAttribute("aria-describedby");
  });
});
