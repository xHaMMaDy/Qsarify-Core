import { expect, test } from "@playwright/test"

test.describe("workspace Model Playground boundary", () => {
  test("unauthenticated users see the safe empty workspace-model state", async ({ page }) => {
    await page.goto("/ModelPlayground")
    await expect(page.getByRole("heading", { name: "Approved QSAR Playground" })).toBeVisible()
    await expect(page.getByText("No approved workspace model is deployed yet")).toBeVisible()
    await expect(page.getByText("Arbitrary pickle uploads remain disabled.")).toBeVisible()
    await expect(page.getByRole("link", { name: "Open study workspace" })).toHaveAttribute("href", "/TargetModelingWorkspace")
  })

  test("deployment registry refuses unauthenticated access", async ({ request }) => {
    const response = await request.get("/api/target-intelligence/deployments")
    expect(response.status()).toBe(401)
    await expect(response.json()).resolves.toMatchObject({ error: "Authentication is required" })
  })

  test("training-run registry refuses unauthenticated access", async ({ request }) => {
    const response = await request.get("/api/target-intelligence/workspaces/00000000-0000-0000-0000-000000000001/training-runs")
    expect(response.status()).toBe(401)
    await expect(response.json()).resolves.toMatchObject({ error: "Authentication is required" })
  })

  test("empty state remains usable at tablet and mobile widths", async ({ page }) => {
    for (const viewport of [{ width: 768, height: 1024 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport)
      await page.goto("/ModelPlayground")
      await expect(page.getByRole("heading", { name: "Approved QSAR Playground" })).toBeVisible()
      await expect(page.getByRole("link", { name: "Open study workspace" })).toBeVisible()
      await expect(page.locator("body")).not.toHaveCSS("overflow-x", "hidden")
    }
  })
})
