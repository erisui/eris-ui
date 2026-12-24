import { expect, test, type Page } from "@playwright/test";

/**
 * People and coding agents copy the demos into sites that have no <ClientRouter />, where
 * astro:page-load never fires. This site has one, so hide that event from every listener.
 */
const withoutRouter = (page: Page) =>
  page.addInitScript(() => {
    window.addEventListener("astro:page-load", (event) => event.stopImmediatePropagation(), true);
  });

const output = (page: Page, form: string) => page.locator(`${form} output`);
const open = (page: Page, name: string) => page.goto(`/docs/components/${name}/`);

for (const router of [true, false]) {
  test.describe(router ? "Demo scripts with ClientRouter" : "Demo scripts without ClientRouter", () => {
    test.beforeEach(async ({ page }) => {
      if (!router) await withoutRouter(page);
    });

    for (const [name, form, sent] of [
      ["select", "#demo-select-form", "Sent: plan=pro&region=eu"],
      ["combobox", "#demo-combobox-form", "Sent: "],
      ["checkbox", "#demo-checkbox-form", "Sent: "],
      ["switch", "#demo-switch-form", "Sent: "],
      ["radio-group", "#demo-radio-group-form", "Sent: "],
      ["input", "#demo-input-form", "Sent: email=a%40b.co&company="],
    ] as const) {
      test(`${name} form shows what it sends instead of reloading`, async ({ page }) => {
        await open(page, name);
        if (name === "select") {
          await page.locator(form).getByRole("combobox", { name: "Region" }).click();
          await page.getByRole("option", { name: "Europe" }).click();
        }
        if (name === "input") await page.locator(form).getByLabel("Work email").fill("a@b.co");
        // Skips validation, so forms with an empty required field submit too.
        await page.locator(form).evaluate((el: HTMLFormElement) => {
          el.noValidate = true;
          el.requestSubmit();
        });
        await expect(output(page, form)).toContainText(sent);
        expect(new URL(page.url()).search).toBe("");

        await page.locator(form).evaluate((el: HTMLFormElement) => el.reset());
        await expect(output(page, form)).toHaveText("");
      });
    }

    test("change and select events reach the page", async ({ page }) => {
      await open(page, "select");
      await page.locator('[data-eris-id="demo-sort"]').getByRole("combobox").click();
      await page.getByRole("option", { name: "Size" }).click();
      await expect(page.locator("#demo-sort-output")).toHaveText("size");

      await open(page, "combobox");
      await page.locator('[data-eris-id="demo-combobox-sort"]').getByRole("combobox").click();
      await page.getByRole("option", { name: "Size" }).click();
      await expect(page.locator("#demo-combobox-sort-output")).toHaveText("size");

      await open(page, "menu");
      await page.locator('[data-eris-id="demo-events"]').getByRole("button", { name: "Sort by" }).click();
      await page.getByRole("menuitem", { name: "Size" }).click();
      await expect(page.locator("#demo-events-output")).toHaveText("size");
    });

    test("select all follows its children and sets them", async ({ page }) => {
      await open(page, "checkbox");
      const all = page.getByRole("checkbox", { name: "All notifications" });
      const mixed = () => all.evaluate((el: HTMLInputElement) => el.indeterminate);
      await expect.poll(mixed).toBe(true);
      await page.locator('[data-eris-id="demo-all"]').click();
      for (const name of ["Comments", "Mentions", "Invites"]) {
        await expect(page.locator("#demo-kinds").getByRole("checkbox", { name })).toBeChecked();
      }
      await page.locator("#demo-kinds label", { hasText: "Mentions" }).click();
      await expect.poll(mixed).toBe(true);
    });

    test("each toast button shows one toast", async ({ page }) => {
      for (const [id, title] of [
        ["toast-basic", "Changes saved"],
        ["toast-info", "Update ready"],
        ["toast-success", "Copied to clipboard"],
        ["toast-warning", "Storage almost full"],
        ["toast-error", "Could not save"],
        ["toast-action", "Project archived"],
        ["toast-promise", "Deployed"],
        ["toast-stacked", "Build #1 finished"],
      ] as const) {
        await open(page, "toast");
        await page.locator(`#${id}`).click();
        await expect(page.getByText(title, { exact: true })).toHaveCount(1);
      }
      await open(page, "toast");
      await page.getByRole("button", { name: "Top left" }).click();
      await expect(page.getByText("Event created", { exact: true })).toHaveCount(1);
    });
  });
}
