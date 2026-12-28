import { test, expect } from "@playwright/test";
test("local onboarding has no token step, detects Codex and lets you browse projects", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "A second pair of eyes. Without the handoff.",
    }),
  ).toBeVisible();
  await expect(page.locator("#project-name")).not.toHaveText(
    "Finding your project…",
  );
  await expect(page.getByLabel("Owner token")).toHaveCount(0);
  await expect(page.locator("#agent-status")).not.toHaveText("Checking…");
  await expect(page.getByLabel("03 · WHAT SHOULD IT CHECK?")).toHaveValue(
    /Review my latest changes/,
  );
  await page.getByRole("button", { name: "Choose a different folder" }).click();
  await expect(page.locator("#folders")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Use this folder" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
