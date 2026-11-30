import { expect, test } from "@playwright/test"

async function adminRequest(base: string, key: string, path: string, method: string, body?: unknown) {
  const response = await fetch(`${base}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`fixture ${method} ${path} failed: ${response.status}`)
  return payload
}

test.describe("authenticated training lifecycle fixture", () => {
  test.setTimeout(90_000)

  test("queued training can be cancelled and retried from the workspace", async ({ page }) => {
    test.skip(!process.env.E2E_EMAIL || !process.env.E2E_PASSWORD || !process.env.E2E_USER_ID || !process.env.E2E_SUPABASE_URL || !process.env.E2E_SERVICE_ROLE_KEY, "temporary beta fixture was not supplied")
    const base = process.env.E2E_SUPABASE_URL!
    const key = process.env.E2E_SERVICE_ROLE_KEY!
    const userId = process.env.E2E_USER_ID!
    const workspace = ((await adminRequest(base, key, "ti_workspaces", "POST", { user_id: userId, name: "Fixture Training Lifecycle Workspace", status: "planned" })) as Array<{ id: string }>)[0]
    const run = ((await adminRequest(base, key, "ti_training_runs", "POST", {
      workspace_id: workspace.id,
      user_id: userId,
      dataset_ids: [],
      task_type: "classification",
      architecture: "separate_models",
      model_names: ["random_forest"],
      status: "queued",
      progress_stage: "queued",
      progress_percent: 0,
      attempt_count: 1,
      max_attempts: 3,
      expected_cost: 0,
      expected_runtime_seconds: 30,
    })) as Array<{ id: string }>)[0]

    try {
      page.on("dialog", async (dialog) => { await dialog.accept() })
      await page.goto("/login")
      await page.locator("#email").fill(process.env.E2E_EMAIL!)
      await page.locator("#password").fill(process.env.E2E_PASSWORD!)
      await page.getByRole("button", { name: "Sign in", exact: true }).click()
      await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20_000 })
      const trainingRunsResponsePromise = page.waitForResponse((response) => response.url().includes("/training-runs") && response.request().method() === "GET", { timeout: 30_000 })
      await page.goto("/TargetModelingWorkspace")
      const trainingRunsResponse = await trainingRunsResponsePromise
      expect(trainingRunsResponse.status()).toBe(200)
      expect(((await trainingRunsResponse.json()).runs as Array<{ id: string }>).some((item) => item.id === run.id)).toBe(true)
      await expect(page.getByText("Loading study workspace...", { exact: true })).toBeHidden({ timeout: 30_000 })
      await expect(page.getByText("Training runs")).toBeVisible({ timeout: 30_000 })
      await expect(page.getByText("queued · 0%", { exact: true })).toBeVisible({ timeout: 30_000 })
      await page.screenshot({ path: "docs/target-intelligence/visual-review/workspace-training-lifecycle-desktop.png", fullPage: true })
      await page.setViewportSize({ width: 768, height: 1024 })
      await page.screenshot({ path: "docs/target-intelligence/visual-review/workspace-training-lifecycle-tablet.png", fullPage: true })
      await page.setViewportSize({ width: 390, height: 844 })
      await page.screenshot({ path: "docs/target-intelligence/visual-review/workspace-training-lifecycle-mobile.png", fullPage: true })
      await page.setViewportSize({ width: 1440, height: 900 })

      const cancelResponsePromise = page.waitForResponse((response) => response.url().includes(`/training-runs/${run.id}/cancel`) && response.request().method() === "POST")
      await page.getByRole("button", { name: "Cancel", exact: true }).click()
      const cancelResponse = await cancelResponsePromise
      expect(cancelResponse.status()).toBe(200)
      await expect(page.getByText("cancelled · 0%", { exact: true })).toBeVisible()
      expect((await cancelResponse.json()).run.status).toBe("cancelled")

      const retryResponsePromise = page.waitForResponse((response) => response.url().includes(`/training-runs/${run.id}/retry`) && response.request().method() === "POST")
      await page.getByRole("button", { name: "Retry", exact: true }).click()
      const retryResponse = await retryResponsePromise
      expect(retryResponse.status()).toBe(202)
      const retried = (await retryResponse.json()).run as { status: string; attempt_count: number }
      expect(retried.status).toBe("queued")
      expect(retried.attempt_count).toBe(2)
      await expect(page.getByText("queued · 0%", { exact: true })).toBeVisible()
    } finally {
      await adminRequest(base, key, `ti_workspaces?id=eq.${workspace.id}`, "DELETE")
    }
  })
})
