import { expect, test } from "@playwright/test";
import { erisRoot } from "./helpers";

test.use({ javaScriptEnabled: false });

test.describe("SSR without JavaScript", () => {
  test("Button and Dialog render safely with closed overlays hidden", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Disabled", exact: true })).toBeDisabled();

    const dialogs = page.locator('[data-eris="dialog"]');
    const count = await dialogs.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const dialog = dialogs.nth(i);
      await expect(dialog).not.toHaveAttribute("data-ready");
      await expect(dialog.locator('[data-part="backdrop"]')).toHaveAttribute("hidden", "");
      await expect(dialog.locator('[data-part="backdrop"]')).toHaveAttribute("data-state", "closed");
      const content = dialog.locator('[data-part="content"]');
      await expect(content).toHaveAttribute("hidden", "");
      await expect(content).toHaveAttribute("data-state", "closed");
      await expect(content).toBeHidden();
    }

    await expect(
      erisRoot(page, "create-project").getByRole("button", { name: "Create project" }),
    ).toBeVisible();
  });

  test("Tabs shows only the default panel before hydration", async ({ page }) => {
    await page.goto("/tabs");

    const settings = erisRoot(page, "settings");
    await expect(settings).not.toHaveAttribute("data-ready");

    const panels = settings.locator('[data-part="content"]');
    await expect(panels).toHaveCount(4);
    await expect(panels.nth(0)).toBeVisible();
    await expect(panels.nth(0)).toContainText("Change your name and avatar.");
    for (let i = 1; i < 4; i++) {
      await expect(panels.nth(i)).toBeHidden();
    }

    const code = erisRoot(page, "code");
    await expect(code).not.toHaveAttribute("data-ready");
    await expect(code.locator('[data-part="content"][data-value="npm"]')).toBeHidden();
    await expect(code.locator('[data-part="content"][data-value="pnpm"]')).toBeVisible();
    await expect(code.locator('[data-part="content"][data-value="bun"]')).toBeHidden();
  });

  test("Accordion hides non-default-open items via CSS before hydration", async ({ page }) => {
    await page.goto("/accordion");

    const faq = erisRoot(page, "faq");
    await expect(faq).not.toHaveAttribute("data-ready");

    const openItem = faq.locator('[data-part="item"][data-value="astro"]');
    await expect(openItem).toHaveAttribute("data-default-open", "");
    await expect(openItem.locator('> [data-part="content"]')).toBeVisible();

    for (const value of ["styles", "pro", "license"]) {
      const item = faq.locator(`[data-part="item"][data-value="${value}"]`);
      await expect(item).not.toHaveAttribute("data-default-open");
      await expect(item.locator('> [data-part="content"]')).toBeHidden();
    }

    const multi = erisRoot(page, "multi");
    await expect(multi).not.toHaveAttribute("data-ready");
    await expect(multi.locator('[data-part="item"][data-value="one"] > [data-part="content"]')).toBeVisible();
    await expect(multi.locator('[data-part="item"][data-value="two"] > [data-part="content"]')).toBeVisible();
    await expect(
      multi.locator('[data-part="item"][data-value="three"] > [data-part="content"]'),
    ).toBeHidden();
  });

  test("Popover renders closed content hidden before JS runs", async ({ page }) => {
    await page.goto("/popover");

    const popovers = page.locator('[data-eris="popover"]');
    const count = await popovers.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const popover = popovers.nth(i);
      await expect(popover).not.toHaveAttribute("data-ready");
      const content = popover.locator('[data-part="content"]');
      await expect(content).toHaveAttribute("hidden", "");
      await expect(content).toHaveAttribute("data-state", "closed");
      await expect(content).toBeHidden();
    }

    await expect(erisRoot(page, "basic").getByRole("button", { name: "Share" })).toBeVisible();
  });

  test("Menu renders closed content hidden before JS runs", async ({ page }) => {
    await page.goto("/menu");

    const menus = page.locator('[data-eris="menu"]');
    const count = await menus.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const menu = menus.nth(i);
      await expect(menu).not.toHaveAttribute("data-ready");
      const content = menu.locator('[data-part="content"]');
      await expect(content).toHaveAttribute("hidden", "");
      await expect(content).toHaveAttribute("data-state", "closed");
      await expect(content).toBeHidden();
    }

    await expect(erisRoot(page, "actions").getByRole("button", { name: "Actions" })).toBeVisible();
  });

  test("DatePicker renders closed calendar and initial hidden input attributes", async ({ page }) => {
    await page.goto("/date-picker");

    const pickers = page.locator('[data-eris="date-picker"]');
    const count = await pickers.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const picker = pickers.nth(i);
      await expect(picker).not.toHaveAttribute("data-ready");
      const content = picker.locator('[data-part="content"]');
      await expect(content).toHaveAttribute("hidden", "");
      await expect(content).toBeHidden();
    }

    const basicInput = erisRoot(page, "basic").locator('input[data-part="hidden-input"]');
    await expect(basicInput).toHaveAttribute("name", "departure");
    await expect(basicInput).toHaveAttribute("value", "2028-02-28");
    await expect(erisRoot(page, "basic").locator('[data-part="value-text"]')).toHaveText("02/28/2028");

    const rangeInputs = erisRoot(page, "range").locator('input[data-part="hidden-input"]');
    await expect(rangeInputs).toHaveCount(2);
    await expect(rangeInputs.nth(0)).toHaveAttribute("name", "arrival");
    await expect(rangeInputs.nth(0)).toHaveAttribute("value", "2028-02-27");
    await expect(rangeInputs.nth(1)).toHaveAttribute("name", "checkout");
    await expect(rangeInputs.nth(1)).toHaveAttribute("value", "2028-02-29");

    const bookingInput = page.locator('input[data-part="hidden-input"][name="booking"]');
    await expect(bookingInput).toHaveAttribute("value", "2028-01-01");
    await expect(bookingInput).toHaveAttribute("form", "trip");
    await expect(bookingInput).toBeDisabled();

    const returnInput = erisRoot(page, "linked").locator('input[data-part="hidden-input"]');
    await expect(returnInput).toHaveAttribute("name", "return");
    await expect(returnInput).toHaveAttribute("form", "trip");
    await expect(returnInput).toHaveAttribute("value", "");
  });

  test("Select renders closed listbox and initial hidden select attributes", async ({ page }) => {
    await page.goto("/select");

    const selects = page.locator('[data-eris="select"]');
    const count = await selects.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const select = selects.nth(i);
      await expect(select).not.toHaveAttribute("data-ready");
      const content = select.locator('[data-part="content"]');
      await expect(content).toHaveAttribute("hidden", "");
      await expect(content).toHaveAttribute("data-state", "closed");
      await expect(content).toBeHidden();
    }

    const plan = erisRoot(page, "plan");
    await expect(plan).toHaveAttribute("data-default-value", "pro");
    const planSelect = plan.locator('select[data-part="hidden-select"]');
    await expect(planSelect).toHaveAttribute("name", "plan");
    await expect(planSelect).toHaveAttribute("required", "");

    const disabledSelect = erisRoot(page, "disabled").locator('select[data-part="hidden-select"]');
    await expect(disabledSelect).toBeDisabled();
  });

  test("Combobox renders closed listbox and initial hidden input attributes", async ({ page }) => {
    await page.goto("/combobox");

    const comboboxes = page.locator('[data-eris="combobox"]');
    const count = await comboboxes.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const combobox = comboboxes.nth(i);
      await expect(combobox).not.toHaveAttribute("data-ready");
      const content = combobox.locator('[data-part="content"]');
      await expect(content).toHaveAttribute("hidden", "");
      await expect(content).toHaveAttribute("data-state", "closed");
      await expect(content).toBeHidden();
    }

    const planInput = erisRoot(page, "plan").locator('input[data-part="hidden-input"]');
    await expect(planInput).toHaveAttribute("name", "plan");
    await expect(planInput).toHaveAttribute("value", "pro");

    const regionInput = erisRoot(page, "region").locator('input[data-part="hidden-input"]');
    await expect(regionInput).toHaveAttribute("name", "region");
    await expect(regionInput).toHaveAttribute("value", "");

    const disabledInput = erisRoot(page, "disabled").locator('input[data-part="hidden-input"]');
    await expect(disabledInput).toBeDisabled();
  });

  test("Tooltip renders closed content hidden before JS runs", async ({ page }) => {
    await page.goto("/tooltip");

    const tooltips = page.locator('[data-eris="tooltip"]');
    const count = await tooltips.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const tooltip = tooltips.nth(i);
      await expect(tooltip).not.toHaveAttribute("data-ready");
      const content = tooltip.locator('[data-tooltip-part="content"]');
      await expect(content).toHaveAttribute("hidden", "");
      await expect(content).toHaveAttribute("data-state", "closed");
      await expect(content).toBeHidden();
    }

    await expect(erisRoot(page, "instant").getByRole("button", { name: "Instant" })).toBeVisible();
  });

  test("Heatmap renders static and interactive grids without JS", async ({ page }) => {
    await page.goto("/heatmap");

    const basic = erisRoot(page, "basic");
    await expect(basic).not.toHaveAttribute("data-ready");
    await expect(basic.locator('[data-part="grid"]')).toHaveAttribute("role", "img");
    await expect(basic.locator('[data-part="grid"]')).toHaveAttribute(
      "aria-label",
      "Commits per day over 26 weeks",
    );
    expect(await basic.locator('[data-part="cell"][data-level]').count()).toBeGreaterThan(0);

    const scrub = erisRoot(page, "scrub");
    await expect(scrub).not.toHaveAttribute("data-ready");
    await expect(scrub.locator('[data-part="grid"]')).toHaveAttribute("role", "application");
    await expect(scrub.locator('[data-part="grid"]')).toHaveAttribute("tabindex", "0");
    await expect(scrub.locator('[data-part="readout"]')).toHaveAttribute("data-state", "closed");
  });

  test("Snippet renders command text and accessible copy button without JS", async ({ page }) => {
    await page.goto("/snippet");

    const install = erisRoot(page, "install");
    await expect(install).not.toHaveAttribute("data-ready");
    await expect(install).toHaveAttribute("data-value", "npx eris-ui@latest init");
    await expect(install.locator("code")).toHaveText("npx eris-ui@latest init");
    await expect(install.getByRole("button", { name: "Copy" })).toBeVisible();

    const german = erisRoot(page, "german");
    await expect(german.getByRole("button", { name: "In die Zwischenablage kopieren" })).toBeVisible();
  });

  test("Toast renders empty live region and template without JS", async ({ page }) => {
    await page.goto("/toast");

    const defaultToaster = erisRoot(page, "default");
    await expect(defaultToaster).not.toHaveAttribute("data-ready");
    const region = defaultToaster.locator('[data-part="group"]');
    await expect(region).toHaveAttribute("role", "region");
    await expect(region).toHaveAttribute("aria-live", "polite");
    await expect(region).toHaveAttribute("aria-label", "Notifications (Alt+T)");
    await expect(region.locator('[data-part="root"]')).toHaveCount(0);
    await expect(defaultToaster.locator('template[data-part="template"]')).toHaveCount(1);
  });

  test("Kbd renders keycaps and shortcut groups without JS", async ({ page }) => {
    await page.goto("/kbd");

    await expect(page.locator("kbd#enter")).toHaveText("Enter");
    await expect(page.locator("#command-k kbd")).toHaveCount(2);
    await expect(page.locator("#command-k")).toContainText("⌘");
    await expect(page.locator("#command-k")).toContainText("K");
  });

  test("Input renders expected native form attributes without JS", async ({ page }) => {
    await page.goto("/input");

    const basic = page.locator("input#basic");
    await expect(basic).toHaveAttribute("name", "name");

    const readOnly = page.locator("input#read-only");
    await expect(readOnly).toHaveAttribute("value", "Eris");
    await expect(readOnly).toHaveAttribute("readonly", "");

    const errorInput = page.locator("input#error");
    await expect(errorInput).toHaveAttribute("type", "email");
    await expect(errorInput).toHaveAttribute("value", "rav@");
    await expect(errorInput).toHaveAttribute("aria-invalid", "true");
    await expect(errorInput).toHaveAttribute("aria-describedby", "error-description error-error");

    const required = page.locator("input#required");
    await expect(required).toHaveAttribute("name", "email");
    await expect(required).toHaveAttribute("required", "");
  });

  test("Textarea renders expected native form attributes without JS", async ({ page }) => {
    await page.goto("/textarea");

    const basic = page.locator("textarea#basic");
    await expect(basic).toHaveAttribute("name", "message");
    await expect(basic).toHaveValue("Hello");

    const readOnly = page.locator("textarea#read-only");
    await expect(readOnly).toHaveValue("Locked");
    await expect(readOnly).toHaveAttribute("readonly", "");

    const errorArea = page.locator("textarea#error");
    await expect(errorArea).toHaveAttribute("aria-invalid", "true");
    await expect(errorArea).toHaveAttribute("aria-describedby", "bio-tip error-description error-error");

    const required = page.locator("textarea#required");
    await expect(required).toHaveAttribute("name", "feedback");
    await expect(required).toHaveAttribute("required", "");
  });

  test("Checkbox renders expected native input attributes without JS", async ({ page }) => {
    await page.goto("/checkbox");

    const terms = erisRoot(page, "terms").locator('input[type="checkbox"]');
    await expect(erisRoot(page, "terms")).not.toHaveAttribute("data-ready");
    await expect(terms).toHaveAttribute("name", "terms");
    await expect(terms).toHaveAttribute("value", "accepted");
    await expect(terms).toHaveAttribute("checked", "");

    const news = erisRoot(page, "news").locator('input[type="checkbox"]');
    await expect(news).toHaveAttribute("name", "news");
    await expect(news).toHaveAttribute("value", "on");
    await expect(news).not.toHaveAttribute("checked");

    const disabledOn = erisRoot(page, "disabled-on").locator('input[type="checkbox"]');
    await expect(disabledOn).toBeDisabled();
    await expect(disabledOn).toHaveAttribute("checked", "");

    await expect(erisRoot(page, "mixed")).toHaveAttribute("data-default-indeterminate", "");
    await expect(erisRoot(page, "invalid").locator('input[type="checkbox"]')).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(erisRoot(page, "read-only").locator('input[type="checkbox"]')).toHaveAttribute(
      "aria-readonly",
      "true",
    );
  });

  test("Switch renders expected native input attributes without JS", async ({ page }) => {
    await page.goto("/switch");

    const marketing = erisRoot(page, "marketing").locator('input[type="checkbox"]');
    await expect(erisRoot(page, "marketing")).not.toHaveAttribute("data-ready");
    await expect(marketing).toHaveAttribute("role", "switch");
    await expect(marketing).toHaveAttribute("name", "marketing");
    await expect(marketing).toHaveAttribute("value", "yes");
    await expect(marketing).toHaveAttribute("checked", "");

    const beta = erisRoot(page, "beta").locator('input[type="checkbox"]');
    await expect(beta).toHaveAttribute("role", "switch");
    await expect(beta).toHaveAttribute("name", "beta");
    await expect(beta).toHaveAttribute("value", "on");
    await expect(beta).not.toHaveAttribute("checked");

    const disabledOn = erisRoot(page, "disabled-on").locator('input[type="checkbox"]');
    await expect(disabledOn).toBeDisabled();
    await expect(disabledOn).toHaveAttribute("checked", "");
  });

  test("RadioGroup renders group metadata and native radio inputs without JS", async ({ page }) => {
    await page.goto("/radio-group");

    const plan = erisRoot(page, "form-plan");
    await expect(plan).not.toHaveAttribute("data-ready");
    await expect(plan).toHaveAttribute("role", "radiogroup");
    await expect(plan).toHaveAttribute("data-name", "plan");
    await expect(plan).toHaveAttribute("data-default-value", "pro");
    await expect(plan).toHaveAttribute("aria-orientation", "vertical");

    const radios = plan.locator('input[type="radio"]');
    await expect(radios).toHaveCount(3);
    await expect(radios.nth(0)).toHaveAttribute("value", "free");
    await expect(radios.nth(1)).toHaveAttribute("value", "pro");
    await expect(radios.nth(2)).toHaveAttribute("value", "team");

    const disabledItem = erisRoot(page, "disabled-item").locator('input[type="radio"][value="tue"]');
    await expect(disabledItem).toBeDisabled();
  });
});
