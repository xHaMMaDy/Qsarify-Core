import { expect, test } from "@playwright/test"

async function adminRequest(base: string, key: string, path: string, method: string, body?: unknown) {
  const url = path.startsWith("auth/") ? `${base}/${path}` : `${base}/rest/v1/${path}`
  const response = await fetch(url, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`fixture ${method} ${path} failed: ${response.status}`)
  return payload
}

async function cleanupUser(base: string, key: string, userId: string) {
  for (const path of [`ti_model_deployments?user_id=eq.${userId}`, `ti_model_artifacts?user_id=eq.${userId}`, `ti_training_runs?user_id=eq.${userId}`, `ti_training_datasets?user_id=eq.${userId}`, `ti_study_plan_versions?user_id=eq.${userId}`, `ti_study_plans?user_id=eq.${userId}`, `ti_workspace_targets?user_id=eq.${userId}`, `ti_workspaces?user_id=eq.${userId}`, `ti_messages?user_id=eq.${userId}`, `ti_reports?user_id=eq.${userId}`, `ti_runs?user_id=eq.${userId}`]) await adminRequest(base, key, path, "DELETE")
  await adminRequest(base, key, `auth/v1/admin/users/${userId}`, "DELETE")
}

test.describe("authenticated cross-user Target Modeling isolation", () => {
  test.setTimeout(60_000)

  test("cannot read, cancel, or create training runs in another user's workspace", async ({ page }) => {
    test.skip(!process.env.E2E_EMAIL || !process.env.E2E_PASSWORD || !process.env.E2E_SUPABASE_URL || !process.env.E2E_SERVICE_ROLE_KEY, "temporary beta fixture was not supplied")
    const base = process.env.E2E_SUPABASE_URL!
    const key = process.env.E2E_SERVICE_ROLE_KEY!
    const otherEmail = `codex-isolation-other-${Date.now()}@example.com`
    const otherPassword = `Qsarify-E2E-${Date.now()}!aA1`
    const otherUser = (await adminRequest(base, key, "auth/v1/admin/users", "POST", { email: otherEmail, password: otherPassword, email_confirm: true })) as { id: string }
    const workspace = ((await adminRequest(base, key, "ti_workspaces", "POST", { user_id: otherUser.id, name: "Fixture Other User Workspace", status: "planned" })) as Array<{ id: string }>)[0]
    const run = ((await adminRequest(base, key, "ti_training_runs", "POST", { workspace_id: workspace.id, user_id: otherUser.id, dataset_ids: [], task_type: "classification", architecture: "separate_models", model_names: ["random_forest"], status: "queued", progress_stage: "queued", progress_percent: 0, attempt_count: 1, expected_cost: 0, expected_runtime_seconds: 30 })) as Array<{ id: string }>)[0]

    try {
      await page.goto("/login")
      await page.locator("#email").fill(process.env.E2E_EMAIL!)
      await page.locator("#password").fill(process.env.E2E_PASSWORD!)
      await page.getByRole("button", { name: "Sign in", exact: true }).click()
      await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20_000 })

      const registry = await page.evaluate(async (workspaceId) => {
        const response = await fetch(`/api/target-intelligence/workspaces/${workspaceId}/training-runs`)
        return { status: response.status, body: await response.json() }
      }, workspace.id)
      expect(registry.status).toBe(200)
      expect(registry.body.runs).toEqual([])

      const detail = await page.evaluate(async ({ workspaceId, runId }) => {
        const response = await fetch(`/api/target-intelligence/workspaces/${workspaceId}/training-runs/${runId}`)
        return { status: response.status, body: await response.json() }
      }, { workspaceId: workspace.id, runId: run.id })
      expect(detail.status).toBe(404)

      const cancel = await page.evaluate(async ({ workspaceId, runId }) => {
        const response = await fetch(`/api/target-intelligence/workspaces/${workspaceId}/training-runs/${runId}/cancel`, { method: "POST" })
        return { status: response.status, body: await response.json() }
      }, { workspaceId: workspace.id, runId: run.id })
      expect(cancel.status).toBe(404)

      const create = await page.evaluate(async (workspaceId) => {
        const response = await fetch(`/api/target-intelligence/workspaces/${workspaceId}/training-runs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm_training: true, dataset_ids: ["00000000-0000-0000-0000-000000000099"], task_type: "classification", architecture: "separate_models", model_names: ["random_forest"] }) })
        return { status: response.status, body: await response.json() }
      }, workspace.id)
      expect(create.status).toBe(404)
      expect(create.body.error).toContain("Workspace not found")
    } finally {
      await cleanupUser(base, key, otherUser.id)
    }
  })
})

