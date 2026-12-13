import { expect, test } from "@playwright/test";
import { capturePageErrors, expectNoSeriousA11yIssuesInBothThemes } from "./helpers";

const GUIDES = [
  {
    path: "/docs/guides/astro-modal/",
    mdPath: "/docs/guides/astro-modal.md",
    heading: "Build an accessible modal in Astro without React",
    titlePattern: /Accessible Modal in Astro Without React - Eris UI/,
  },
  {
    path: "/docs/guides/view-transitions/",
    mdPath: "/docs/guides/view-transitions.md",
    heading: "Use Eris UI with Astro view transitions",
    titlePattern: /Astro View Transitions and ClientRouter Guide - Eris UI/,
  },
] as const;

function stripCode(md: string): string {
  return md.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]+`/g, "");
}

for (const guide of GUIDES) {
  test(`${guide.path} renders cleanly with Markdown alternate and no serious a11y issues`, async ({
    page,
    request,
  }) => {
    const errors = capturePageErrors(page);

    const res = await page.goto(guide.path);
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText(guide.heading);
    await expect(page).toHaveTitle(guide.titlePattern);
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute(
      "href",
      `https://erisui.dev${guide.path}`,
    );
    await expect(page.locator('head link[rel="alternate"][type="text/markdown"]')).toHaveAttribute(
      "href",
      `https://erisui.dev${guide.mdPath}`,
    );

    await expectNoSeriousA11yIssuesInBothThemes(page);

    const mdRes = await request.get(guide.mdPath);
    expect(mdRes.status()).toBe(200);
    expect(mdRes.headers()["content-type"]).toMatch(/^text\/markdown\b/i);
    const md = await mdRes.text();
    expect(md).toMatch(new RegExp(`^# ${guide.heading}\\n`));
    const prose = stripCode(md);
    expect(prose).not.toMatch(/^import\s+.+\s+from\s+/m);
    expect(prose).not.toMatch(/<(Demo|Install|CodeBlock|Toaster|kbd)\b/);

    expect(errors).toEqual([]);
  });
}

test("/docs/guides/astro-modal/ demo traps keyboard focus, returns focus on Escape and shows source code", async ({
  page,
}) => {
  await page.goto("/docs/guides/astro-modal/");

  const trigger = page.getByRole("button", { name: "Create project", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog", { name: "Create project" });
  await expect(dialog).toBeVisible();

  const nameInput = dialog.getByLabel("Name");
  const cancelButton = dialog.getByRole("button", { name: "Cancel", exact: true });
  const deployButton = dialog.getByRole("button", { name: "Deploy", exact: true });

  await expect(nameInput).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancelButton).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(deployButton).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(nameInput).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(deployButton).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  const demo = page.locator('[data-eris-id="demo-guide-astro-modal-basic"]');
  await demo.getByRole("tab", { name: "Code" }).click();
  await expect(demo.locator("pre")).toContainText(
    'import Dialog from "@/components/ui/dialog/Dialog.astro";',
  );
});

test("/docs/components/dialog/ links to both Astro guides", async ({ page }) => {
  await page.goto("/docs/components/dialog/");

  const article = page.locator("main article");
  const modalLink = article.locator('a[href="/docs/guides/astro-modal/"]').first();
  const vtLink = article.locator('a[href="/docs/guides/view-transitions/"]').first();

  await expect(modalLink).toBeVisible();
  await expect(vtLink).toBeVisible();

  await modalLink.click();
  await expect(page).toHaveURL(/\/docs\/guides\/astro-modal\/$/);
  await expect(page.locator("h1")).toHaveText("Build an accessible modal in Astro without React");
});

test("two ClientRouter round trips between the guides preserve keyboard behaviour without duplicated handlers", async ({
  page,
}) => {
  const errors = capturePageErrors(page);

  await page.goto("/docs/guides/astro-modal/");
  await page.evaluate(() => {
    (window as unknown as { __vtGuideSession?: string }).__vtGuideSession = "alive";
  });

  async function verifyModalPage() {
    const trigger = page.getByRole("button", { name: "Create project", exact: true });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Create project" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Name")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  }

  async function verifyTransitionsPage() {
    const tabs = page.locator('[data-eris-id="settings"]');
    const account = tabs.getByRole("tab", { name: "Account" });
    const password = tabs.getByRole("tab", { name: "Password" });
    const notifications = tabs.getByRole("tab", { name: "Notifications" });

    await account.click();
    await expect(account).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowRight");
    await expect(password).toHaveAttribute("aria-selected", "true");
    await expect(password).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(notifications).toHaveAttribute("aria-selected", "true");
  }

  await verifyModalPage();

  for (let trip = 1; trip <= 2; trip += 1) {
    await page.locator('main article a[href="/docs/guides/view-transitions/"]').first().click();
    await expect(page).toHaveURL(/\/docs\/guides\/view-transitions\/$/);
    await verifyTransitionsPage();

    await page.locator('main article a[href="/docs/guides/astro-modal/"]').first().click();
    await expect(page).toHaveURL(/\/docs\/guides\/astro-modal\/$/);
    await verifyModalPage();

    const session = await page.evaluate(
      () => (window as unknown as { __vtGuideSession?: string }).__vtGuideSession,
    );
    expect(session).toBe("alive");
  }

  expect(errors).toEqual([]);
});
