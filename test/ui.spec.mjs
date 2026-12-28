import { test, expect } from "@playwright/test";
test("owner registers agent, assigns review and accepts submitted evidence", async ({
  page,
  request,
}) => {
  const key = "ui-test-owner-token-000000000000000000000";
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByLabel("Owner token").fill(key);
  await page.getByRole("button", { name: "Connect workspace" }).click();
  await expect(page.getByText("Connected · private workspace")).toBeVisible();
  await page.getByLabel("Agent ID").fill("ui-reviewer");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.locator("#credential")).toBeVisible();
  const credential = (await page.locator("#credential").textContent()).split(
    "AGENTMESH_TOKEN=",
  )[1];
  await page.getByLabel("Title", { exact: true }).fill("Review CSV export");
  await page.getByLabel("Objective").fill("Verify quoting");
  await page.getByLabel("Git commit").fill("a".repeat(40));
  await page.getByLabel("Assigned agent").selectOption("ui-reviewer");
  await page.getByLabel("Scope and restrictions").fill("Read only");
  await page.getByLabel("Required checks").fill("CSV test");
  await page.getByRole("button", { name: "Create review task" }).click();
  await expect(
    page.getByRole("heading", { name: "Review CSV export" }),
  ).toBeVisible();
  const headers = { Authorization: "Bearer " + credential };
  const tasks = await (await request.get("/api/tasks", { headers })).json();
  const id = tasks[0].id;
  await request.post("/api/tasks/" + id + "/claim", { headers, data: {} });
  await request.post("/api/tasks/" + id + "/submit", {
    headers,
    data: {
      revision: 1,
      summary: "Quoting verified",
      checks: [{ name: "CSV test", outcome: "passed", evidence: "CI run 42" }],
    },
  });
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText("Quoting verified")).toBeVisible();
  await page.getByRole("button", { name: "Accept result" }).click();
  await expect(page.locator(".badge")).toHaveText("completed");
  await page.getByRole("button", { name: "View history" }).click();
  await expect(page.locator(".task pre")).toContainText("accept");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
