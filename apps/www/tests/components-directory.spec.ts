import { expect, test } from "@playwright/test";
import { docsNav } from "../src/nav";
import {
  capturePageErrors,
  expectNoSeriousA11yIssuesInBothThemes,
  getBreadcrumbJsonLd,
} from "./helpers";

const componentItems = docsNav.find((group) => group.title === "Components")!.items;

test("/docs/components/ renders all component links before JS, with canonical, Markdown alternate and sitemap entry", async ({
  browser,
  request,
}) => {
  // Raw HTML check (strictly before any JS executes) + canonical + Markdown alternate.
  const res = await request.get("/docs/components/");
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain('<link rel="canonical" href="https://erisui.dev/docs/components/">');
  expect(html).toContain(
    '<link rel="alternate" type="text/markdown" href="https://erisui.dev/docs/components.md"',
  );

  // Render in a JS-disabled browser context to verify all component links are visible without JS.
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/docs/components/");
  await expect(page.locator("h1")).toHaveText("Components");
  const directory = page.getByRole("region", { name: "Component directory" });
  for (const item of componentItems) {
    const link = directory.locator(`a[href="${item.href}"]`);
    await expect(link).toBeVisible();
    await expect(link).toHaveText(item.label);
  }
  await context.close();

  // Markdown endpoint serves all components.
  const mdRes = await request.get("/docs/components.md");
  expect(mdRes.status()).toBe(200);
  expect(mdRes.headers()["content-type"]).toMatch(/^text\/markdown\b/i);
  const md = await mdRes.text();
  expect(md).toMatch(/^# Components\n/);
  for (const item of componentItems) {
    expect(md).toContain(`https://erisui.dev${item.href}`);
  }

  // Sitemap lists /docs/components/ with a lastmod timestamp.
  const sitemap = await (await request.get("/sitemap-0.xml")).text();
  expect(sitemap).toMatch(
    /<loc>https:\/\/erisui\.dev\/docs\/components\/<\/loc><lastmod>[^<]+<\/lastmod>/,
  );
});

test("/docs/components/ loads cleanly without a11y issues in dark and light themes", async ({ page }) => {
  const errors = capturePageErrors(page);

  const res = await page.goto("/docs/components/");
  expect(res?.status()).toBe(200);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page).toHaveTitle(/Eris UI/);

  await expectNoSeriousA11yIssuesInBothThemes(page);
  expect(errors).toEqual([]);
});

test("/docs/components/ supports keyboard filtering, arrow navigation, clear and no-matches state", async ({
  page,
}) => {
  await page.goto("/");
  const browseLink = page.getByRole("link", { name: "Browse components", exact: true });
  await expect(browseLink).toHaveAttribute("href", "/docs/components/");
  await browseLink.click();
  await expect(page).toHaveURL(/\/docs\/components\/$/);

  const directory = page.getByRole("region", { name: "Component directory" });
  const filter = directory.getByRole("searchbox", { name: "Filter components" });
  const links = directory.locator("a[data-component-link]:visible");
  await expect(links).toHaveCount(componentItems.length);

  // `/` shortcut focuses the filter input.
  await page.keyboard.press("/");
  await expect(filter).toBeFocused();

  // Keyboard typing filters by name/description, including Combobox.
  await page.keyboard.type("combobox");
  await expect(links).toHaveCount(1);
  await expect(links.first()).toHaveAttribute("href", "/docs/components/combobox/");
  await expect(directory.getByRole("status")).toHaveText("Showing 1 component for “combobox”.");

  // ArrowDown moves focus from filter to first visible component link; ArrowUp returns to filter.
  await page.keyboard.press("ArrowDown");
  await expect(links.first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(filter).toBeFocused();

  // Escape clears the active filter and restores all components.
  await page.keyboard.press("Escape");
  await expect(filter).toHaveValue("");
  await expect(filter).toBeFocused();
  await expect(links).toHaveCount(componentItems.length);

  // No-matches state shows message and Clear filter button restores the full list.
  await filter.fill("zzzz-no-match");
  await expect(links).toHaveCount(0);
  await expect(directory.locator("[data-components-empty-text]")).toBeVisible();
  await expect(directory.locator("[data-components-empty-text]")).toHaveText(
    "No components match “zzzz-no-match”.",
  );
  await expect(directory.getByRole("status")).toHaveText("No components match “zzzz-no-match”.");
  await directory.getByRole("button", { name: "Clear filter", exact: true }).last().click();
  await expect(filter).toHaveValue("");
  await expect(filter).toBeFocused();
  await expect(links).toHaveCount(componentItems.length);

  // Inline clear button clears active query and returns focus to input.
  await filter.fill("dialog");
  await expect(directory.locator('a[href="/docs/components/dialog/"]')).toBeVisible();
  expect(await links.count()).toBeLessThan(componentItems.length);
  await directory.locator("[data-components-clear]").click();
  await expect(filter).toHaveValue("");
  await expect(filter).toBeFocused();
  await expect(links).toHaveCount(componentItems.length);
});

test("/docs/components/ direct load supports multi-item arrow navigation at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs/components/");

  const directory = page.getByRole("region", { name: "Component directory" });
  const filter = directory.getByRole("searchbox", { name: "Filter components" });
  const accordion = directory.getByRole("link", { name: "Accordion", exact: true });
  const button = directory.getByRole("link", { name: "Button", exact: true });
  const buttonGroup = directory.getByRole("link", { name: "Button Group", exact: true });

  await filter.focus();
  await expect(filter).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(accordion).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(button).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(buttonGroup).toBeFocused();

  await page.keyboard.press("ArrowUp");
  await expect(button).toBeFocused();
});

test("nav, docs links and breadcrumb JSON-LD use /docs/components/ as the directory", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("header nav").getByRole("link", { name: "Components", exact: true })).toHaveAttribute(
    "href",
    "/docs/components/",
  );

  await page.goto("/docs/");
  await expect(page.locator("main article").getByRole("link", { name: "components", exact: true })).toHaveAttribute(
    "href",
    "/docs/components/",
  );
  await expect(page.locator("aside nav").getByRole("link", { name: "Components", exact: true })).toHaveAttribute(
    "href",
    "/docs/components/",
  );

  await page.goto("/docs/components/");
  const dirBreadcrumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(dirBreadcrumbs.locator("li")).toHaveText(["Docs", "/Components"]);
  await expect(dirBreadcrumbs.locator('[aria-current="page"]')).toHaveText("Components");
  expect(await getBreadcrumbJsonLd(page)).toEqual([
    { "@type": "ListItem", position: 1, name: "Docs", item: "https://erisui.dev/docs/" },
    { "@type": "ListItem", position: 2, name: "Components", item: "https://erisui.dev/docs/components/" },
  ]);

  await page.goto("/docs/components/dialog/");
  const compBreadcrumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(compBreadcrumbs.getByRole("link", { name: "Components", exact: true })).toHaveAttribute(
    "href",
    "/docs/components/",
  );
  expect(await getBreadcrumbJsonLd(page)).toEqual([
    { "@type": "ListItem", position: 1, name: "Docs", item: "https://erisui.dev/docs/" },
    { "@type": "ListItem", position: 2, name: "Components", item: "https://erisui.dev/docs/components/" },
    { "@type": "ListItem", position: 3, name: "Dialog", item: "https://erisui.dev/docs/components/dialog/" },
  ]);
});

test("/docs/components/ keeps the Copy Markdown menu above the filter bar", async ({ page }) => {
  await page.goto("/docs/components/");

  await page.getByRole("button", { name: "More AI options" }).click();
  const menu = page.getByRole("menu", { name: "More AI options" });
  await expect(menu).toBeVisible();

  for (const name of ["View as Markdown", "Open in Claude", "Open in ChatGPT"]) {
    const item = menu.getByRole("menuitem", { name });
    const box = await item.boundingBox();
    if (!box) throw new Error(`Expected ${name} to have a bounding box`);
    const hit = await page.evaluate(
      ([x, y]) => {
        const content = document.querySelector('[data-eris-id="page-ai-menu"] [data-part="content"]');
        const el = document.elementFromPoint(x, y);
        return {
          inMenu: Boolean(el && content?.contains(el)),
          hitTag: el?.tagName.toLowerCase() ?? null,
          hitId: el?.id || null,
          groupIsolation: content
            ?.closest('[role="group"]')
            ? getComputedStyle(content.closest('[role="group"]')!).isolation
            : null,
        };
      },
      [box.x + box.width / 2, box.y + box.height / 2],
    );
    expect(hit, `${name} should be above page controls`).toMatchObject({ inMenu: true });
  }
});
