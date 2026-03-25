import { expect, test } from "@playwright/test";

const mockApiBase = "http://127.0.0.1:4011";

test.beforeEach(async ({ request }) => {
  await request.post(`${mockApiBase}/__reset`);
});

test("renders overview metrics and navigates to plan detail", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Safety Console for Agent Actions" })).toBeVisible();
  await expect(page.getByText("Awaiting Approval")).toBeVisible();
  await expect(page.getByText("High Risk Plans")).toBeVisible();

  await page.getByRole("link", { name: "Plans" }).click();
  await expect(page.getByRole("heading", { name: "Typed plan intake" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Send release update to the ops channel" })).toBeVisible();

  await page.getByRole("link", { name: "Open Plan Detail" }).first().click();
  await expect(page.getByRole("heading", { name: "Send release update to the ops channel" })).toBeVisible();
  await expect(page.getByText("Would post the release update and notify an external recipient.")).toBeVisible();
  await expect(page.getByText("External recipient detected.")).toBeVisible();
});

test("shows approval gating and starts the sign-in flow from the security console", async ({ page }) => {
  await page.goto("/approvals");

  await expect(page.getByRole("heading", { name: "Approval inbox" })).toBeVisible();
  await expect(page.getByText("step-up required")).toBeVisible();
  await expect(page.getByRole("button", { name: "Verify Passkey Step-Up" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toBeDisabled();

  await page.getByRole("link", { name: "Security" }).click();
  await expect(page.getByRole("heading", { name: "Security settings" })).toBeVisible();
  await expect(page.getByText("Not authenticated")).toBeVisible();

  await page.getByLabel("Email").fill("approver@airlock.local");
  await page.getByLabel("Organization").fill("demo-org");
  await page.getByRole("button", { name: "Start Sign-In" }).click();

  await expect(page.getByText("Ready to authenticate Approver with an existing passkey.")).toBeVisible();
});

test("requests rollback from execution detail and reflects the updated rollback state", async ({ page }) => {
  await page.goto("/executions/execution-1");

  await expect(page.getByRole("heading", { name: "Execution execution-1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Request Rollback" })).toBeVisible();

  await page.getByRole("button", { name: "Request Rollback" }).click();

  await expect(page.getByText("rollback.requested")).toBeVisible();
  await expect(page.getByText("Rollback available no")).toBeVisible();
  await expect(page.getByRole("button", { name: "Request Rollback" })).toHaveCount(0);

  await page.getByRole("link", { name: "Audit" }).click();
  await expect(page.getByRole("heading", { name: "Audit explorer" })).toBeVisible();
  await expect(page.getByText("approval.requested")).toBeVisible();
});
