import { expect, test, type Page } from "@playwright/test";
import { erisRoot } from "./helpers";

/** Follow a link through a view transition and wait until the new page has settled. */
async function follow(page: Page, link: string, path: string) {
  await page.getByRole("link", { name: link, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"));
}

test.describe("mountAll", () => {
  test("a root that throws while mounting or cleaning up does not stop the others", async ({ page }) => {
    const uncaught: Error[] = [];
    page.on("pageerror", (error) => uncaught.push(error));
    const logged: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") logged.push(message.text());
    });

    await page.goto("/mount/one");
    // The second root of the same kind still mounts after the first one threw.
    await expect(erisRoot(page, "broken-mount")).not.toHaveAttribute("data-ready");
    await expect(erisRoot(page, "broken-cleanup")).toHaveAttribute("data-ready", "");
    await expect(erisRoot(page, "fresh-one")).toHaveAttribute("data-ready", "");
    const freshOne = await erisRoot(page, "fresh-one").elementHandle();

    // Leaving runs the throwing cleanup first, and the new page has a root that throws again.
    await follow(page, "Go to page two", "/mount/two");
    await expect(erisRoot(page, "fresh-two")).toHaveAttribute("data-ready", "");
    expect(await freshOne!.evaluate((el) => [el.isConnected, "ready" in el.dataset])).toEqual([false, false]);

    expect(uncaught).toEqual([]);
    expect(logged.join("\n")).toContain("mount failed on purpose");
    expect(logged.join("\n")).toContain("cleanup failed on purpose");
  });

  test("keeps a transition:persist root running, and cleans it up once a page drops it", async ({ page }) => {
    await page.goto("/mount/one");
    const persisted = erisRoot(page, "persisted");
    const tab = (name: string) => persisted.getByRole("tab", { name, exact: true });
    await tab("Two").click();
    await expect(tab("Two")).toHaveAttribute("aria-selected", "true");
    const kept = await persisted.elementHandle();

    await follow(page, "Go to page two", "/mount/two");
    await expect(erisRoot(page, "fresh-two")).toHaveAttribute("data-ready", "");
    // The same element and machine: a restarted machine would select its default tab again.
    expect(await kept!.evaluate((el) => el === document.querySelector('[data-eris-id="persisted"]'))).toBe(
      true,
    );
    await expect(tab("Two")).toHaveAttribute("aria-selected", "true");
    await tab("Three").click();
    await expect(tab("Three")).toHaveAttribute("aria-selected", "true");

    // The second page has no persisted tabs, so Astro drops them and their machine must stop.
    await follow(page, "Second page", "/second");
    expect(await kept!.evaluate((el) => [el.isConnected, "ready" in el.dataset])).toEqual([false, false]);
  });

  test("mounts HTML added after load, such as a server island, and cleans up what is removed", async ({
    page,
  }) => {
    await page.goto("/");
    const original = erisRoot(page, "create-project");
    await original.evaluate((el) => {
      const island = document.createElement("div");
      island.id = "island";
      island.innerHTML = el.outerHTML.replaceAll("create-project", "late-project");
      // An island holds server HTML, which no machine has touched yet.
      island.querySelectorAll('[data-part="close-trigger"]').forEach((close) => {
        (close as HTMLElement).dataset.part = "close";
      });
      document.querySelector("main")!.append(island);
    });
    const late = erisRoot(page, "late-project");
    await late.getByRole("button", { name: "Create project" }).click();
    await expect(late.getByRole("dialog")).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("overflow", "hidden");

    // Removing it while open must not leave the page locked or hidden from assistive tech.
    await page.locator("#island").evaluate((el) => el.remove());
    await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
    await expect(page.locator("body")).not.toHaveCSS("pointer-events", "none");
    await expect(page.locator("nav")).not.toHaveAttribute("aria-hidden");

    await original.getByRole("button", { name: "Create project" }).click();
    await expect(original.getByRole("dialog")).toBeVisible();
  });

  test("moving a root in the page keeps its machine", async ({ page }) => {
    await page.goto("/mount/one");
    const tabs = erisRoot(page, "fresh-one");
    await tabs.getByRole("tab", { name: "Two" }).click();
    await tabs.evaluate((el) => document.querySelector("main")!.prepend(el));
    await expect(tabs.getByRole("tab", { name: "Two" })).toHaveAttribute("aria-selected", "true");
    await tabs.getByRole("tab", { name: "One" }).click();
    await expect(tabs.getByRole("tab", { name: "One" })).toHaveAttribute("aria-selected", "true");
  });

  const pages: Record<string, string> = {
    accordion: "/accordion",
    avatar: "/avatar",
    "avatar-stack": "/avatar-stack",
    checkbox: "/checkbox",
    combobox: "/combobox",
    "date-picker": "/date-picker",
    dialog: "/",
    menu: "/menu",
    popover: "/popover",
    "radio-group": "/radio-group",
    select: "/select",
    sheet: "/sheet",
    snippet: "/snippet",
    switch: "/switch",
    tabs: "/tabs",
    tooltip: "/tooltip",
  };

  for (const [name, path] of Object.entries(pages)) {
    test(`${name} removes the listeners it added to its parts when it is cleaned up`, async ({ page }) => {
      await page.addInitScript(() => {
        type Entry = { el: Element; type: string; listener: unknown; capture: boolean; live: boolean };
        const entries: Entry[] = [];
        // Component scripts mount before the first astro:page-load; page scripts add theirs after it.
        let mounting = true;
        document.addEventListener("astro:page-load", () => (mounting = false), { once: true });
        const capture = (options?: boolean | AddEventListenerOptions) =>
          typeof options === "boolean" ? options : Boolean(options?.capture);
        const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype;
        EventTarget.prototype.addEventListener = function (type, listener, options) {
          const once = typeof options === "object" && options.once;
          // Astro's hover prefetch adds these to every link and never removes them.
          const prefetch = type === "mouseenter" || type === "mouseleave";
          if (
            mounting &&
            !once &&
            !prefetch &&
            listener &&
            this instanceof Element &&
            this.closest("[data-eris]")
          ) {
            entries.push({ el: this, type, listener, capture: capture(options), live: true });
          }
          add.call(this, type, listener, options);
        };
        EventTarget.prototype.removeEventListener = function (type, listener, options) {
          for (const entry of entries) {
            if (entry.el === this && entry.type === type && entry.listener === listener) {
              if (entry.capture === capture(options)) entry.live = false;
            }
          }
          remove.call(this, type, listener, options);
        };
        (window as unknown as { leftover: () => { tracked: number; live: string[] } }).leftover = () => ({
          tracked: entries.length,
          live: entries
            .filter((entry) => entry.live)
            .map(({ el, type }) => {
              const root = el.closest<HTMLElement>("[data-eris]")!;
              const what = el === root ? "root" : ((el as HTMLElement).dataset.part ?? el.localName);
              return `${root.dataset.eris}#${root.dataset.erisId} ${what} on${type}`;
            }),
        });
      });

      await page.goto(path);
      await page.waitForFunction(() => document.readyState === "complete");
      // Leaving through a view transition runs every component's cleanup.
      await follow(page, "Second page", "/second");
      const { tracked, live } = await page.evaluate(() =>
        (window as unknown as { leftover: () => { tracked: number; live: string[] } }).leftover(),
      );
      expect(tracked).toBeGreaterThan(0);
      expect(live).toEqual([]);
    });
  }
});
