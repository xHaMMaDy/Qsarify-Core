import { expect, test } from "@playwright/test"

test.describe("authenticated Target Modeling Workspace", () => {
  test("real Supabase session reaches the owner-scoped workspace", async ({ page }) => {
    test.skip(!process.env.E2E_EMAIL || !process.env.E2E_PASSWORD, "temporary beta auth fixture was not supplied")
    await page.goto("/login?next=/TargetModelingWorkspace")
    await page.locator("#email").fill(process.env.E2E_EMAIL!)
    await page.locator("#password").fill(process.env.E2E_PASSWORD!)
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await page.waitForURL((url) => url.pathname === "/TargetModelingWorkspace" || url.pathname === "/dashboard", { timeout: 20_000 })
    await page.goto("/TargetModelingWorkspace")
    await expect(page.getByRole("heading", { name: "Studies" })).toBeVisible()
    await expect(page.getByText(/No Study yet|Create a Study|Loading Studies/i)).toBeVisible()
    const workspaceResponse = await page.evaluate(async () => {
      const response = await fetch("/api/target-intelligence/workspaces")
      return { status: response.status, body: await response.json() }
    })
    expect(workspaceResponse.status).toBe(200)
    expect(workspaceResponse.body.workspaces || workspaceResponse.body.workspace).toBeTruthy()
  })
})
