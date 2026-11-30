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

async function cleanupUser(base: string, key: string, userId: string) {
  const paths = [
    `ti_model_deployments?user_id=eq.${userId}`,
    `ti_model_artifacts?user_id=eq.${userId}`,
    `ti_training_runs?user_id=eq.${userId}`,
    `ti_training_datasets?user_id=eq.${userId}`,
    `ti_study_plan_versions?user_id=eq.${userId}`,
    `ti_study_plans?user_id=eq.${userId}`,
    `ti_workspace_targets?user_id=eq.${userId}`,
    `ti_workspaces?user_id=eq.${userId}`,
    `ti_messages?user_id=eq.${userId}`,
    `ti_reports?user_id=eq.${userId}`,
    `ti_runs?user_id=eq.${userId}`,
  ]
  for (const path of paths) await adminRequest(base, key, path, "DELETE")
  const response = await fetch(`${base}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: { apikey: key, Authorization: `Bearer ${key}` } })
  if (!response.ok) throw new Error(`fixture DELETE auth user failed: ${response.status}`)
}

test.describe("authenticated regression workspace fixture", () => {
  test.setTimeout(180_000)

  test("regression training exposes regression metrics before approval", async ({ page }) => {
    test.skip(!process.env.E2E_EMAIL || !process.env.E2E_PASSWORD || !process.env.E2E_USER_ID || !process.env.E2E_SUPABASE_URL || !process.env.E2E_SERVICE_ROLE_KEY, "temporary beta fixture was not supplied")
    const base = process.env.E2E_SUPABASE_URL!
    const key = process.env.E2E_SERVICE_ROLE_KEY!
    const userId = process.env.E2E_USER_ID!
    const run = ((await adminRequest(base, key, "ti_runs", "POST", { user_id: userId, question: "Fixture regression QSAR verification", input_type: "free_text", access_mode: "authenticated_only", status: "completed", progress_stage: "completed", progress_percent: 100, requested_sources: ["chembl"], ranking_weights: { biological_relevance: 0.4, evidence_quality: 0.3, qsar_readiness: 0.3 } })) as Array<{ id: string }>)[0]
    const report = ((await adminRequest(base, key, "ti_reports", "POST", { run_id: run.id, user_id: userId, report_version: "fixture-regression-v1", report: { query: { question: "Fixture regression QSAR verification" }, provenance: { sources: [] }, targets: [] } })) as Array<{ id: string }>)[0]
    const workspace = ((await adminRequest(base, key, "ti_workspaces", "POST", { user_id: userId, name: "Fixture Regression Workspace", status: "planned" })) as Array<{ id: string }>)[0]
    const target = ((await adminRequest(base, key, "ti_workspace_targets", "POST", { workspace_id: workspace.id, user_id: userId, report_id: report.id, target_key: "P12345", target_snapshot: { canonical_name: "Fixture regression target", identifiers: { uniprot: "P12345", chembl_target: "CHEMBL999999" }, scores: { biological_relevance: 90, evidence_quality: 80, qsar_readiness: 75 } } })) as Array<{ id: string }>)[0]
    const plan = { architecture: "separate_models", task_types: ["regression"], endpoint_policy: { compatible_groups: [{ endpoints: ["IC50"], units: ["nM"] }], incompatible_combinations: ["IC50 with Ki"], pactivity_conversion: { allowed: false } }, target_encoding: "none", candidate_models: ["random_forest", "extra_trees"], split_strategy: "scaffold_disjoint", applicability_domain: { method: "morgan_tanimoto" }, warnings: ["Fixture-labelled rows; not a production scientific result."], rationale: ["Fixture regression UI/integration verification."], estimated_runtime_minutes: 1, confidence: 1, requires_user_confirmation: true }
    const studyPlan = ((await adminRequest(base, key, "ti_study_plans", "POST", { workspace_id: workspace.id, user_id: userId, status: "edited", current_version: 1 })) as Array<{ id: string }>)[0]
    await adminRequest(base, key, "ti_study_plan_versions", "POST", { study_plan_id: studyPlan.id, user_id: userId, version_number: 1, plan, user_edits: {}, provider_route: { source: "fixture" } })
    const records = ["CCO", "CCN", "CCC", "CCCl", "CCBr", "C1CCCCC1", "c1ccccc1", "COC", "CNC", "CC(=O)O"].map((smiles, index) => ({ smiles, pIC50: 5 + index / 10, target_identity: "P12345", scaffold: `regression-scaffold-${index}` }))
    await adminRequest(base, key, "ti_training_datasets", "POST", { workspace_id: workspace.id, workspace_target_id: target.id, user_id: userId, dataset_version: 1, status: "collected", collection_config: { source: "fixture_e2e", clearly_labelled_fixture: true }, record_count: records.length, records })

    try {
      page.on("dialog", async (dialog) => { await dialog.accept() })
      await page.goto("/login")
      await page.locator("#email").fill(process.env.E2E_EMAIL!)
      await page.locator("#password").fill(process.env.E2E_PASSWORD!)
      await page.getByRole("button", { name: "Sign in", exact: true }).click()
      await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20_000 })
      await page.goto("/TargetModelingWorkspace")
      await expect(page.getByText("Dataset v1")).toBeVisible({ timeout: 30_000 })
      await page.getByRole("button", { name: "Run chemical curation" }).click()
      await expect(page.getByRole("button", { name: "Prepare training features" })).toBeVisible({ timeout: 30_000 })
      await page.getByRole("button", { name: "Prepare training features" }).click()
      await expect(page.getByRole("button", { name: "Confirm and train" })).toBeVisible({ timeout: 30_000 })
      await page.getByRole("button", { name: "Confirm and train" }).click()
      await expect(page.getByText(/completed · 100%/i)).toBeVisible({ timeout: 90_000 })
      await expect(page.getByText("Model candidates and review", { exact: true })).toBeVisible({ timeout: 30_000 })
      await expect(page.getByText("rmse:", { exact: false }).first()).toBeVisible()
      await expect(page.getByText("mae:", { exact: false }).first()).toBeVisible()
      await expect(page.getByText("r2:", { exact: false }).first()).toBeVisible()
      await expect(page.getByText("AD mean similarity:", { exact: false }).first()).toBeVisible()
      await page.getByText("Model candidates and review", { exact: true }).evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest" }))
      await page.screenshot({ path: "docs/target-intelligence/visual-review/workspace-model-review-regression.png", fullPage: true })
      await expect(page.getByRole("button", { name: "Approve" }).first()).toBeVisible()
    } finally {
      await cleanupUser(base, key, userId)
    }
  })
})

