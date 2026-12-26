import { expect, test } from "@playwright/test";
import { expectNoSeriousViolations, leaveAndReturn } from "./helpers";

test.describe("Avatar Stack", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/avatar-stack");
  });

  test("shows four overlapping initials by default and counts the remaining people", async ({ page }) => {
    const group = page.getByRole("group", { name: "Reviewers" });
    const faces = group.getByRole("img");
    await expect(faces).toHaveCount(4);
    await expect(faces.first()).toHaveAccessibleName("Alex Kim");
    await expect(faces.first()).toContainText("AK");
    const more = group.getByRole("button", { name: "Show 3 more people" });
    await expect(more.getByText("+3", { exact: true })).toBeVisible();
    const [a, b] = await faces.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()));
    expect(b.left).toBeLessThan(a.right);
    expect(b.left).toBeGreaterThan(a.left + a.width / 2);
    const editors = page.getByRole("group", { name: "Editors" });
    await expect(editors.getByRole("img")).toHaveCount(3);
    await expect(editors.getByRole("button")).toHaveCount(0);
  });

  test("shows each person's name on keyboard focus and dismisses it with Escape", async ({ page }) => {
    const group = page.getByRole("group", { name: "Editors" });
    await group.getByRole("img").first().focus();
    await page.keyboard.press("Tab");
    const tip = page.getByRole("tooltip", { name: "Nina Lee" });
    await expect(tip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
    await expect(group.getByRole("img", { name: "Nina Lee" })).toBeFocused();
  });

  test("expands only this group, collapses on Escape and restores focus", async ({ page }) => {
    const group = page.getByRole("group", { name: "Reviewers" });
    const more = group.getByRole("button", { name: /3 more/i });
    await more.press("Enter");
    await expect(group.getByRole("img")).toHaveCount(7);
    await expect(group.getByRole("img", { name: "Evan Cole" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Design team" }).getByRole("img")).toHaveCount(3);
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await expect(group.getByRole("img")).toHaveCount(4);
  });

  test("keeps the Blots distinct when the full team appears on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const group = page.getByRole("group", { name: "Design team" });
    await group.getByRole("button").click();
    const faces = group.getByRole("img");
    await expect(faces).toHaveCount(7);
    const artwork = await faces.evaluateAll((els) =>
      els.map((el) => Array.from(el.querySelectorAll("path"), (p) => p.getAttribute("d")).join(" ")),
    );
    expect(new Set(artwork).size).toBe(7);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await group.getByRole("button", { name: /show fewer/i }).click();
    await expect(faces).toHaveCount(3);
  });

  test("still expands after a view transition", async ({ page }) => {
    await leaveAndReturn(page, "Avatar Stack", "/avatar-stack");
    const group = page.getByRole("group", { name: "Reviewers" });
    await group.getByRole("button").click();
    await expect(group.getByRole("img")).toHaveCount(7);
  });

  test("has no serious accessibility violations", async ({ page }) => {
    await expectNoSeriousViolations(page);
  });
});
