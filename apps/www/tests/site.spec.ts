import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { docsNav } from "../src/nav";
import { markdownPathForPathname } from "../src/lib/markdown";
import { capturePageErrors, expectNoSeriousA11yIssues } from "./helpers";
// @ts-expect-error worker.mjs is a standalone zero-dep Cloudflare Worker module without a .d.ts file.
import edgeWorker, { SECURITY_HEADERS } from "../worker.mjs";

// Every docs page in the sidebar, so a new component page is covered without editing this list.
const docPaths = docsNav.flatMap((group) => [
  ...(group.href ? [group.href] : []),
  ...group.items.map((item) => item.href),
]);
const pages = ["/", ...docPaths];

// `astro preview` ignores public/_headers, so every page in this file loads with the production
// security headers added here. Chromium logs each CSP violation as a console error.
test.beforeEach(async ({ page }) => {
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...SECURITY_HEADERS } });
  });
});

for (const path of pages) {
  test(`${path} loads without errors, CSP violations or serious a11y issues`, async ({ page }) => {
    const errors = capturePageErrors(page);
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    expect(res?.headers()["content-security-policy"]).toBe(SECURITY_HEADERS["Content-Security-Policy"]);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page).toHaveTitle(/Eris UI/);
    await expectNoSeriousA11yIssues(page);
    expect(errors).toEqual([]);
  });
}

test("guides are discoverable in docs search and the full Markdown export", async ({ request }) => {
  const guides = docsNav.find((section) => section.title === "Guides")!.items;
  const search = await (await request.get("/search.json")).json();
  const full = await (await request.get("/llms-full.txt")).text();
  const intro = await (await request.get("/docs/index.md")).text();
  for (const { href } of guides) {
    expect(search).toContainEqual(expect.objectContaining({ href, parent: "Guides", kind: "page" }));
    expect(full).toContain(`URL: https://erisui.dev${href}`);
    expect(intro).toContain(href);
    const html = await (await request.get(href)).text();
    expect(html).toContain(`rel="canonical" href="https://erisui.dev${href}"`);
  }
});

test("public/_headers sets the worker's security headers on every path and caches /search.json", () => {
  const rules = new Map(
    readFileSync(new URL("../public/_headers", import.meta.url), "utf8")
      .trim()
      .split(/\n\s*\n/)
      .map((block) => {
        const [path, ...lines] = block.split("\n");
        return [path.trim(), Object.fromEntries(lines.map((line) => line.trim().split(/:\s*(.*)/s, 2)))];
      }),
  );
  expect(rules.get("/*")).toEqual(SECURITY_HEADERS);
  expect(rules.get("/search.json")).toEqual({ "Cache-Control": "public, max-age=300" });
});

test("serves the registry as JSON", async ({ request }) => {
  const index = await request.get("/r/registry.json");
  expect(index.ok()).toBe(true);
  const names = (await index.json()).items.map((i: { name: string }) => i.name);
  expect(names).toEqual(expect.arrayContaining(["eris-core", "accordion", "button", "dialog", "tabs"]));
  const dialog = await (await request.get("/r/dialog.json")).json();
  expect(dialog.files.length).toBeGreaterThan(3);
  expect(dialog.files.every((f: { content: string }) => f.content.length > 0)).toBe(true);
});

test("the sitemap lists every page with lastmod and robots.txt points to it", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Sitemap: https://erisui.dev/sitemap-index.xml");
  const index = await request.get("/sitemap-index.xml");
  expect(index.ok()).toBe(true);
  expect(await index.text()).toContain("https://erisui.dev/sitemap-0.xml");
  const urls = await (await request.get("/sitemap-0.xml")).text();
  // Sitemap entries match the canonical URLs, which end in a slash, and carry a lastmod timestamp.
  for (const path of pages) {
    const loc = `https://erisui.dev${path.replace(/\/?$/, "/")}`;
    expect(urls).toMatch(
      new RegExp(`<loc>${loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</loc><lastmod>[^<]+</lastmod>`),
    );
  }
  expect(urls).not.toContain("404");
});

test("returns the 404 page for unknown paths", async ({ page }) => {
  const res = await page.goto("/nope/");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "This page does not exist." })).toBeVisible();
});

test("demos on docs pages work, including after client-side navigation", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Docs", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/$/);
  await page.getByRole("link", { name: "Dialog", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/components\/dialog\/$/);

  await page.getByRole("button", { name: "Create project", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Create project" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.getByRole("link", { name: "Tabs", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/components\/tabs\/$/);
  const demo = page.locator('[data-eris-id="settings"]');
  await demo.getByRole("tab", { name: "Account" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(demo.getByRole("tab", { name: "Password" })).toHaveAttribute("aria-selected", "true");
});

test("toast demos work after client-side navigation and when Basic shows the Code tab", async ({ page }) => {
  await page.goto("/docs/components/toast/");
  await page.getByRole("link", { name: "Dialog", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/components\/dialog\/$/);
  await page.getByRole("link", { name: "Toast", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/components\/toast\/$/);

  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  const defaultToasts = page.locator('[data-eris-id="default"] [data-part="root"][data-state="open"]');
  await expect(defaultToasts).toHaveCount(1);
  await expect(defaultToasts.first()).toBeVisible();

  // Switching the Basic demo to Code must not hide notifications for the rest of the page.
  await page.locator('[data-eris-id="demo-toast-basic"]').getByRole("tab", { name: "Code" }).click();
  await page.getByRole("button", { name: "Error", exact: true }).click();
  await expect(defaultToasts).toHaveCount(2);
  await expect(defaultToasts.first()).toBeVisible();
  await expect(defaultToasts.first()).toContainText("Could not save");

  await page.getByRole("button", { name: "Add expanded toast", exact: true }).click();
  const stackedToasts = page.locator('[data-eris-id="stacked-demo"] [data-part="root"][data-state="open"]');
  await expect(stackedToasts).toHaveCount(1);
  await expect(stackedToasts.first()).toBeVisible();
});

test("the Code tab shows the demo source", async ({ page }) => {
  await page.goto("/docs/components/dialog/");
  const demo = page.locator('[data-eris-id="demo-dialog-basic"]');
  await demo.getByRole("tab", { name: "Code" }).click();
  await expect(demo.locator("pre")).toContainText(
    'import Dialog from "@/components/ui/dialog/Dialog.astro";',
  );
});

test("the Select demo stays clickable over the install tabs after hovering an option", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 950 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/docs/components/select/");

  const trigger = page.getByRole("combobox", { name: "Framework" });
  await trigger.click();
  const list = page.getByRole("listbox", { name: "Framework" });
  await list.getByRole("option", { name: "Astro", exact: true }).hover();

  const option = await list.getByRole("option", { name: "SvelteKit" }).boundingBox();
  const tab = await page.getByRole("tab", { name: "yarn" }).boundingBox();
  if (!option || !tab) throw new Error("Expected the SvelteKit option and yarn tab to be visible");

  const left = Math.max(option.x, tab.x);
  const right = Math.min(option.x + option.width, tab.x + tab.width);
  const top = Math.max(option.y, tab.y);
  const bottom = Math.min(option.y + option.height, tab.y + tab.height);
  expect(right).toBeGreaterThan(left);
  expect(bottom).toBeGreaterThan(top);

  await page.mouse.click((left + right) / 2, (top + bottom) / 2);
  await expect(trigger).toHaveText("SvelteKit");
  const form = page.locator("form").filter({ has: trigger });
  await expect.poll(() => form.evaluate((el) => new FormData(el as HTMLFormElement).get("framework"))).toBe("sveltekit");
});

test("the Combobox demo filters, shows empty results, selects over the install tabs and shows Code", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 950 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/docs/components/combobox/");

  const box = page.getByRole("combobox", { name: "Framework" });
  await box.fill("zzzz");
  await expect(page.getByText("No framework found.", { exact: true })).toBeVisible();
  await box.fill("");
  const list = page.getByRole("listbox", { name: "Framework" });
  await list.getByRole("option", { name: "Astro", exact: true }).hover();

  const option = await list.getByRole("option", { name: "SvelteKit" }).boundingBox();
  const tab = await page.getByRole("tab", { name: "yarn" }).boundingBox();
  if (!option || !tab) throw new Error("Expected the SvelteKit option and yarn tab to be visible");

  const left = Math.max(option.x, tab.x);
  const right = Math.min(option.x + option.width, tab.x + tab.width);
  const top = Math.max(option.y, tab.y);
  const bottom = Math.min(option.y + option.height, tab.y + tab.height);
  expect(right).toBeGreaterThan(left);
  expect(bottom).toBeGreaterThan(top);

  await page.mouse.click((left + right) / 2, (top + bottom) / 2);
  await expect(box).toHaveValue("SvelteKit");

  const demo = page.locator('[data-eris-id="demo-combobox-basic"]');
  await demo.getByRole("tab", { name: "Code" }).click();
  await expect(demo.locator("pre")).toContainText(
    'import Combobox from "@/components/ui/combobox/Combobox.astro";',
  );
});

test("install commands come from the registry", async ({ page }) => {
  await page.goto("/docs/components/tabs/");
  await expect(page.locator('[data-eris-id="install-tabs"]').locator("pre").first()).toContainText(
    "npx eris-ui@latest add tabs",
  );
  await expect(page.getByText("@zag-js/tabs").first()).toBeVisible();
});

test("install note lists npm deps and added registry items", async ({ page }) => {
  await page.goto("/docs/components/tabs/");
  const tabsNote = page.locator('[data-eris-id="install-tabs"] + p');
  await expect(tabsNote).toHaveText("Installs @zag-js/tabs, @zag-js/vanilla.");

  await page.goto("/docs/components/dialog/");
  const dialogNote = page.locator('[data-eris-id="install-dialog"] + p');
  await expect(dialogNote).toHaveText("Installs @zag-js/dialog, @zag-js/vanilla. Also adds button.");
});

test("the snippet demo copies its command and confirms it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/docs/components/snippet/");
  const copy = page.locator('[data-eris-id="snippet-init"]').getByRole("button");
  await expect(copy).toHaveAccessibleName("Copy");
  await copy.click();
  await expect(copy).toHaveAccessibleName("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("npx eris-ui@latest init");
  await expect(page.locator('[data-eris-id="install-snippet"] + p')).toHaveText(
    "Installs @zag-js/clipboard, @zag-js/vanilla. Also adds button.",
  );
});

test("⌘K opens search, finds a heading and goes to it", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog", { name: "Search docs" });
  await expect(dialog).toBeVisible();
  const input = dialog.getByRole("combobox", { name: "Search docs" });
  await expect(input).toBeFocused();
  await expect(dialog.getByRole("option")).toHaveCount(docPaths.length);
  await expect(dialog.locator('[role="option"][href="/docs/components/"]')).toHaveCount(1);

  await input.fill("activation");
  const first = dialog.getByRole("option").first();
  await expect(first).toContainText("Manual activation");
  await expect(first).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/docs\/components\/tabs\/#manual-activation$/);
  await expect(dialog).toBeHidden();
  // Enter on a result loads a new page, and a ⌘K before its scripts run is lost.
  await page.waitForLoadState();

  await page.keyboard.press("ControlOrMeta+k");
  await expect(dialog).toBeVisible();
  await expect(input).toHaveValue("");
  await input.fill("zzzz");
  await expect(dialog.getByText("No results for “zzzz”")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Search docs" })).toBeFocused();
});

test("search arrow keys move the selection and clicking a result navigates", async ({ page }) => {
  await page.goto("/docs/");
  await page.getByRole("button", { name: "Search docs" }).click();
  const dialog = page.getByRole("dialog", { name: "Search docs" });
  await dialog.getByRole("combobox").fill("dialog");
  const options = dialog.getByRole("option");
  // Results render once the index loads, and that resets the selection, so wait for them first.
  await expect(options.first()).toHaveAttribute("href", "/docs/components/dialog/");
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowUp");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await options.first().click();
  await expect(page).toHaveURL(/\/docs\/components\/dialog\/$/);
  await expect(page.locator("h1")).toHaveText("Dialog");
});

test("SEO metadata, structured data, breadcrumbs and homepage showcase links", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Eris UI - Accessible Astro Components (Zag + Tailwind v4)");
  await expect(page.getByRole("link", { name: "Browse components", exact: true })).toHaveAttribute(
    "href",
    "/docs/components/",
  );
  await expect(page.locator('a[href="/docs/components/button/"]').first()).toBeVisible();
  const brokenAnchors = await page.locator('a[href^="#"]').evaluateAll((anchors) =>
    anchors
      .map((anchor) => anchor.getAttribute("href"))
      .filter(
        (href): href is string =>
          Boolean(href && href.length > 1 && !document.getElementById(decodeURIComponent(href.slice(1)))),
      ),
  );
  expect(brokenAnchors).toEqual([]);

  const homeJsonLd = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}",
  );
  const homeTypes = homeJsonLd["@graph"].map((node: { "@type": string }) => node["@type"]);
  expect(homeTypes).toEqual(expect.arrayContaining(["WebSite", "SoftwareSourceCode", "FAQPage"]));
  const faqNode = homeJsonLd["@graph"].find((node: { "@type": string }) => node["@type"] === "FAQPage");
  expect(faqNode.mainEntity.length).toBe(3);
  for (const qa of faqNode.mainEntity) {
    await expect(page.locator('[data-eris-id="home-accordion"]')).toContainText(qa.name);
    await expect(page.locator('[data-eris-id="home-accordion"]')).toContainText(qa.acceptedAnswer.text);
  }

  await page.goto("/docs/components/dialog/");
  const breadcrumbNav = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(breadcrumbNav).toBeVisible();
  await expect(breadcrumbNav.locator("li")).toHaveText(["Docs", "/Components", "/Dialog"]);
  await expect(breadcrumbNav.locator('[aria-current="page"]')).toHaveText("Dialog");

  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "Eris UI");
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1200");
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute("content", "630");
  await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute("content", /.+/);
  await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute("content", /Astro Dialog/);
  await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute("content", /Astro/);
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", /og-image\.png$/);

  const docsJsonLd = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}",
  );
  const docsTypes = docsJsonLd["@graph"].map((node: { "@type": string }) => node["@type"]);
  expect(docsTypes).toEqual(expect.arrayContaining(["BreadcrumbList", "TechArticle"]));
});

test.describe("light theme", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("eris-theme", "light"));
  });

  for (const path of pages) {
    test(`${path} has no serious a11y issues in light`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await expectNoSeriousA11yIssues(page);
      if (process.env.SAVE_THEME_SCREENSHOTS === "1") {
        await page.screenshot({
          path: `test-results/theme/light${path === "/" ? "/index" : path.replace(/\/$/, "")}.png`,
          fullPage: true,
        });
      }
    });
  }

  test("code blocks use the light palette", async ({ page }) => {
    await page.goto("/docs/theming/");
    const pre = page.locator("pre.astro-code").first();
    const luminance = (rgb: string) =>
      rgb
        .match(/\d+/g)!
        .slice(0, 3)
        .reduce((sum, n) => sum + Number(n), 0) / 765;
    expect(luminance(await pre.evaluate((el) => getComputedStyle(el).backgroundColor))).toBeGreaterThan(0.9);
    expect(luminance(await pre.evaluate((el) => getComputedStyle(el).color))).toBeLessThan(0.4);
  });
});

test("the theme toggle switches, and the choice survives navigation and a reload", async ({ page }) => {
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).not.toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f6f6f6");

  await page.getByRole("link", { name: "Docs", exact: true }).click();
  await expect(page).toHaveURL(/\/docs/);
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");

  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(html).not.toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(html).not.toHaveAttribute("data-theme", "light");
});

/** Strip fenced and inline code so JSX/import leak assertions only inspect rendered Markdown prose. */
function stripCode(md: string): string {
  return md.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]+`/g, "");
}

test("serves /llms.txt, /llms-full.txt and clean per-page Markdown for every docs page", async ({
  request,
}) => {
  const llmsRes = await request.get("/llms.txt");
  expect(llmsRes.status()).toBe(200);
  expect(llmsRes.headers()["content-type"]).toContain("text/plain");
  const llmsTxt = await llmsRes.text();
  expect(llmsTxt).toMatch(/^# Eris UI\n/);

  const registry = await (await request.get("/r/registry.json")).json();
  const componentNames: string[] = registry.items
    .map((i: { name: string }) => i.name)
    .filter((name: string) => name !== "eris-core");

  for (const href of docPaths) {
    const mdPath = markdownPathForPathname(href);
    expect(llmsTxt).toContain(`https://erisui.dev${mdPath}`);
  }
  for (const name of componentNames) {
    expect(llmsTxt).toContain(`https://erisui.dev/docs/components/${name}.md`);
    expect(llmsTxt).toContain(`https://erisui.dev/r/${name}.json`);
  }

  // Every internal Markdown link listed in /llms.txt must return 200 with clean Markdown and zero leaked JSX.
  const mdLinks = [...llmsTxt.matchAll(/https:\/\/erisui\.dev(\/docs[^\s)]+\.md)/g)].map((m) => m[1]);
  expect(mdLinks.length).toBe(docPaths.length);

  for (const mdPath of [...mdLinks, "/docs.md"]) {
    const res = await request.get(mdPath);
    expect(res.status(), mdPath).toBe(200);
    expect(res.headers()["content-type"], mdPath).toMatch(/^text\/markdown\b/i);
    const body = await res.text();
    expect(body, mdPath).toMatch(/^# .+/);
    const prose = stripCode(body);
    expect(prose, `${mdPath} leaked MDX import`).not.toMatch(/^import\s+.+\s+from\s+/m);
    expect(prose, `${mdPath} leaked JSX tag`).not.toMatch(/<(Demo|Install|CodeBlock|Toaster|kbd)\b/);
  }

  const dialogMd = await (await request.get("/docs/components/dialog.md")).text();
  expect(dialogMd).toContain("npx eris-ui@latest add dialog");
  expect(dialogMd).toContain("https://erisui.dev/r/dialog.json");
  expect(dialogMd).toContain('import Dialog from "@/components/ui/dialog/Dialog.astro";');
  expect(dialogMd).toContain("## Source & Imports");

  const fullRes = await request.get("/llms-full.txt");
  expect(fullRes.status()).toBe(200);
  expect(fullRes.headers()["content-type"]).toContain("text/plain");
  const fullTxt = await fullRes.text();
  const directory = await request.get("/docs/components.md");
  expect(fullTxt).toContain((await directory.text()).trim());
  for (const name of componentNames) {
    expect(fullTxt).toContain(`https://erisui.dev/r/${name}.json`);
  }
  expect(stripCode(fullTxt)).not.toMatch(/<(Demo|Install|CodeBlock|Toaster|kbd)\b/);
});

test("docs pages advertise Markdown alternates in <head> and support Copy Markdown + Open in AI menu", async ({
  page,
  context,
  request,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/docs/components/dialog/");

  await expect(page.locator('head link[rel="alternate"][type="text/markdown"]')).toHaveAttribute(
    "href",
    "https://erisui.dev/docs/components/dialog.md",
  );
  await expect(page.locator('head link[rel="alternate"][type="text/plain"]')).toHaveAttribute(
    "href",
    "https://erisui.dev/llms.txt",
  );

  const expectedDialogMd = await (await request.get("/docs/components/dialog.md")).text();
  const copyBtn = page.getByRole("button", { name: "Copy Markdown" });
  await copyBtn.click();
  await expect(copyBtn).toHaveAttribute("data-copied", "");
  await expect(copyBtn).toHaveText("Copy Markdown");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expectedDialogMd);

  const aiTrigger = page.getByRole("button", { name: "More AI options" });
  await aiTrigger.click();
  const menu = page.getByRole("menu", { name: "More AI options" });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "View as Markdown" })).toHaveAttribute(
    "href",
    "/docs/components/dialog.md",
  );
  await expect(menu.getByRole("menuitem", { name: "Open in Claude" })).toHaveAttribute(
    "href",
    /https:\/\/claude\.ai\/new\?q=.*dialog\.md/,
  );
  await expect(menu.getByRole("menuitem", { name: "Open in ChatGPT" })).toHaveAttribute(
    "href",
    /https:\/\/chatgpt\.com\/\?hints=search&q=.*dialog\.md/,
  );

  // Regression: highlighting a menu item must keep the positioner's z-index above page controls.
  await page.keyboard.press("ArrowDown");
  const viewItem = menu.getByRole("menuitem", { name: "View as Markdown" });
  const itemBox = await viewItem.boundingBox();
  if (!itemBox) throw new Error("Expected View as Markdown item to be visible");
  const menuLayer = await page.evaluate(
    ([x, y]) => {
      const pos = document.querySelector('[data-eris-id="page-ai-menu"] [data-part="positioner"]');
      const content = document.querySelector('[data-eris-id="page-ai-menu"] [data-part="content"]');
      const hit = document.elementFromPoint(x, y);
      return {
        zIndex: pos ? getComputedStyle(pos).zIndex : null,
        hitInMenu: Boolean(hit && content?.contains(hit)),
      };
    },
    [itemBox.x + itemBox.width / 2, itemBox.y + itemBox.height / 2],
  );
  expect(menuLayer).toEqual({ zIndex: "50", hitInMenu: true });

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  // Client-side navigation via ClientRouter must bind Copy Markdown to the new page.
  await page.getByRole("link", { name: "Tabs", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/components\/tabs\/$/);
  const expectedTabsMd = await (await request.get("/docs/components/tabs.md")).text();
  const tabsCopyBtn = page.getByRole("button", { name: "Copy Markdown" });
  await tabsCopyBtn.click();
  await expect(tabsCopyBtn).toHaveAttribute("data-copied", "");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expectedTabsMd);
});

test("edge worker negotiates Accept: text/markdown, emits discovery Link headers and sets security headers", async () => {
  const assets = new Map<string, { body: string; type: string }>([
    ["/", { body: "<html><body>Home</body></html>", type: "text/html; charset=utf-8" }],
    ["/llms.txt", { body: "# Eris UI\n", type: "text/plain; charset=utf-8" }],
    [
      "/docs/components/dialog/",
      { body: "<html><body>Dialog</body></html>", type: "text/html; charset=utf-8" },
    ],
    ["/docs/components/dialog.md", { body: "# Dialog\n\n> Modal\n", type: "text/markdown; charset=utf-8" }],
  ]);

  const env = {
    ASSETS: {
      async fetch(req: Request) {
        const pathname = new URL(req.url).pathname;
        const hit = assets.get(pathname);
        if (!hit) return new Response("Not found", { status: 404 });
        return new Response(hit.body, {
          status: 200,
          headers: {
            "Content-Type": hit.type,
            "Content-Length": String(Buffer.byteLength(hit.body)),
          },
        });
      },
    },
  };

  // Accept: text/markdown on a docs page serves Markdown with Vary, canonical Link and token estimate.
  const mdRes: Response = await edgeWorker.fetch(
    new Request("https://erisui.dev/docs/components/dialog/", { headers: { Accept: "text/markdown" } }),
    env,
  );
  expect(mdRes.status).toBe(200);
  expect(mdRes.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
  expect(mdRes.headers.get("Vary")).toBe("Accept");
  expect(mdRes.headers.get("Link")).toContain('</docs/components/dialog/>; rel="canonical"');
  expect(mdRes.headers.get("x-markdown-tokens")).toBeTruthy();
  expect(await mdRes.text()).toBe("# Dialog\n\n> Modal\n");

  // Accept: text/markdown on `/` serves /llms.txt as Markdown.
  const homeMdRes: Response = await edgeWorker.fetch(
    new Request("https://erisui.dev/", { headers: { Accept: "text/markdown, text/html;q=0.9" } }),
    env,
  );
  expect(homeMdRes.status).toBe(200);
  expect(homeMdRes.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
  expect(await homeMdRes.text()).toBe("# Eris UI\n");

  // Browser Accept header gets HTML with Vary: Accept and rel="alternate" Markdown discovery.
  const htmlRes: Response = await edgeWorker.fetch(
    new Request("https://erisui.dev/docs/components/dialog/", {
      headers: { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
    }),
    env,
  );
  expect(htmlRes.status).toBe(200);
  expect(htmlRes.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
  expect(htmlRes.headers.get("Vary")).toBe("Accept");
  expect(htmlRes.headers.get("Link")).toContain(
    '</docs/components/dialog.md>; rel="alternate"; type="text/markdown"',
  );

  // Direct .md request returns a single clean Content-Type and canonical Link header.
  const directMdRes: Response = await edgeWorker.fetch(
    new Request("https://erisui.dev/docs/components/dialog.md"),
    env,
  );
  expect(directMdRes.status).toBe(200);
  expect(directMdRes.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
  expect(directMdRes.headers.get("Link")).toContain('</docs/components/dialog/>; rel="canonical"');

  // `/index.html` is the home page too, so its Markdown canonical is `/`, not `/index.html/`.
  const indexMdRes: Response = await edgeWorker.fetch(
    new Request("https://erisui.dev/index.html", { headers: { Accept: "text/markdown" } }),
    env,
  );
  expect(indexMdRes.status).toBe(200);
  expect(indexMdRes.headers.get("Link")).toContain('</>; rel="canonical"');

  // Every response carries the security headers, including a 404 passed straight through from ASSETS.
  const notFoundRes: Response = await edgeWorker.fetch(new Request("https://erisui.dev/missing/"), env);
  expect(notFoundRes.status).toBe(404);
  for (const res of [mdRes, homeMdRes, htmlRes, directMdRes, indexMdRes, notFoundRes]) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(res.headers.get(name)).toBe(value);
  }
});
