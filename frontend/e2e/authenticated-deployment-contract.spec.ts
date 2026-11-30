import { expect, test } from "@playwright/test"

test.describe("authenticated deployment contract", () => {
  test.setTimeout(60_000)

  test("rejects invalid workspace, missing confirmation, and unapproved artifact deployment", async ({ page }) => {
    test.skip(!process.env.E2E_EMAIL || !process.env.E2E_PASSWORD, "temporary beta auth fixture was not supplied")
    await page.goto("/login")
    await page.locator("#email").fill(process.env.E2E_EMAIL!)
    await page.locator("#password").fill(process.env.E2E_PASSWORD!)
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20_000 })

    const invalidWorkspace = await page.evaluate(async () => {
      const response = await fetch("/api/target-intelligence/workspaces/not-a-uuid/deployments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) })
      return { status: response.status, body: await response.json() }
    })
    expect(invalidWorkspace.status).toBe(400)
    expect(invalidWorkspace.body.error).toContain("Invalid workspace ID")

    const workspaceId = "00000000-0000-0000-0000-000000000001"
    const artifactId = "00000000-0000-0000-0000-000000000002"
    const missingConfirmation = await page.evaluate(async ({ workspaceId, artifactId }) => {
      const response = await fetch(`/api/target-intelligence/workspaces/${workspaceId}/deployments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ artifact_id: artifactId }) })
      return { status: response.status, body: await response.json() }
    }, { workspaceId, artifactId })
    expect(missingConfirmation.status).toBe(409)
    expect(missingConfirmation.body.error).toContain("Explicit deployment confirmation")

    const unapprovedArtifact = await page.evaluate(async ({ workspaceId, artifactId }) => {
      const response = await fetch(`/api/target-intelligence/workspaces/${workspaceId}/deployments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ artifact_id: artifactId, confirm_deployment: true }) })
      return { status: response.status, body: await response.json() }
    }, { workspaceId, artifactId })
    expect(unapprovedArtifact.status).toBe(409)
    expect(unapprovedArtifact.body.error).toContain("approved model artifact")
  })
})

