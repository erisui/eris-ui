import { expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

export interface JsonLdBreadcrumbItem {
  "@type": "ListItem";
  position: number;
  name: string;
  item: string;
}

export function capturePageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

export async function expectNoSeriousA11yIssues(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious, JSON.stringify(serious.map((v) => [v.id, v.nodes.map((n) => n.target)]))).toEqual([]);
}

export async function expectNoSeriousA11yIssuesInBothThemes(page: Page): Promise<void> {
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expectNoSeriousA11yIssues(page);
}

export async function getBreadcrumbJsonLd(page: Page): Promise<JsonLdBreadcrumbItem[]> {
  const jsonLd = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) ?? "{}",
  ) as {
    "@graph"?: Array<{ "@type"?: string; itemListElement?: JsonLdBreadcrumbItem[] }>;
  };
  const crumbList = jsonLd["@graph"]?.find((node) => node["@type"] === "BreadcrumbList");
  return crumbList?.itemListElement ?? [];
}
