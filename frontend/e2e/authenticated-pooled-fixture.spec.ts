import { expect, test } from "@playwright/test"

async function adminRequest(base: string, key: string, path: string, method: string, body?: unknown) {
  const url = path.startsWith("../") ? `${base}/${path.slice(3)}` : `${base}/rest/v1/${path}`
  const response = await fetch(url, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: body === undefined ? undefined : JSON.stringify(body) })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`fixture ${method} ${path} failed: ${response.status}`)
  return payload
}

test.describe("authenticated pooled workspace fixture", () => {
  test.setTimeout(180_000)

  test("pooled target identity is selected and reaches prediction", async ({ page }) => {
    test.skip(!process.env.E2E_EMAIL || !process.env.E2E_PASSWORD || !process.env.E2E_USER_ID || !process.env.E2E_SUPABASE_URL || !process.env.E2E_SERVICE_ROLE_KEY, "temporary beta fixture was not supplied")
    const base = process.env.E2E_SUPABASE_URL!
    const key = process.env.E2E_SERVICE_ROLE_KEY!
    const userId = process.env.E2E_USER_ID!
    const run = ((await adminRequest(base, key, "ti_runs", "POST", { user_id: userId, question: "Fixture pooled QSAR verification", input_type: "free_text", access_mode: "authenticated_only", status: "completed", progress_stage: "completed", progress_percent: 100, requested_sources: ["chembl"], ranking_weights: { biological_relevance: 0.4, evidence_quality: 0.3, qsar_readiness: 0.3 } })) as Array<{ id: string }>)[0]
    const report = ((await adminRequest(base, key, "ti_reports", "POST", { run_id: run.id, user_id: userId, report_version: "fixture-pooled-v1", report: { query: { question: "Fixture pooled QSAR verification" }, provenance: { sources: [] }, targets: [] } })) as Array<{ id: string }>)[0]
    const workspace = ((await adminRequest(base, key, "ti_workspaces", "POST", { user_id: userId, name: "Fixture Pooled Workspace", status: "planned" })) as Array<{ id: string }>)[0]
    const targetSnapshots = ["P12345", "P54321"].map((uniprot) => ({ canonical_name: `Fixture target ${uniprot}`, identifiers: { uniprot, chembl_target: `CHEMBL${uniprot.slice(-3)}` }, scores: { biological_relevance: 90, evidence_quality: 80, qsar_readiness: 75 } }))
    const targets = [] as Array<{ id: string }>
    for (let index = 0; index < targetSnapshots.length; index += 1) {
      const target = ((await adminRequest(base, key, "ti_workspace_targets", "POST", { workspace_id: workspace.id, user_id: userId, report_id: report.id, target_key: targetSnapshots[index].identifiers.uniprot, target_snapshot: targetSnapshots[index] })) as Array<{ id: string }>)[0]
      targets.push(target)
      const records = ["CCO", "CCN", "CCC", "CCCl", "CCBr", "C1CCCCC1", "c1ccccc1", "COC", "CNC", "CC(=O)O"].map((smiles, row) => ({ smiles, pIC50: 5 + row / 10, bioactivity_class: row % 2 ? "Active" : "Inactive", target_identity: targetSnapshots[index].identifiers.uniprot, scaffold: `pooled-${index}-${row}` }))
      await adminRequest(base, key, "ti_training_datasets", "POST", { workspace_id: workspace.id, workspace_target_id: target.id, user_id: userId, dataset_version: 1, status: "collected", collection_config: { source: "fixture_e2e", clearly_labelled_fixture: true }, record_count: records.length, records })
    }
    await adminRequest(base, key, "ti_study_plans", "POST", { workspace_id: workspace.id, user_id: userId, status: "edited", current_version: 1 })
    const plan = { architecture: "pooled_multitarget", task_types: ["classification"], endpoint_policy: { compatible_groups: [{ endpoints: ["IC50"], units: ["nM"] }], incompatible_combinations: ["IC50 with Ki"], pactivity_conversion: { allowed: false } }, target_encoding: "one_hot_target_identity", candidate_models: ["random_forest", "extra_trees"], split_strategy: "scaffold_disjoint", applicability_domain: { method: "morgan_tanimoto" }, warnings: ["Fixture-labelled rows; not a production scientific result."], rationale: ["Fixture pooled target identity verification."], estimated_runtime_minutes: 1, confidence: 1, requires_user_confirmation: true }
    const planRow = ((await adminRequest(base, key, `ti_study_plans?workspace_id=eq.${workspace.id}&select=id`, "GET")) as Array<{ id: string }>)[0]
    await adminRequest(base, key, "ti_study_plan_versions", "POST", { study_plan_id: planRow.id, user_id: userId, version_number: 1, plan, user_edits: {}, provider_route: { source: "fixture" } })

    page.on("dialog", async (dialog) => { await dialog.accept() })
    await page.goto("/login")
    await page.locator("#email").fill(process.env.E2E_EMAIL!)
    await page.locator("#password").fill(process.env.E2E_PASSWORD!)
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20_000 })
    await page.goto("/TargetModelingWorkspace")
    await expect(page.getByText("Dataset v1").first()).toBeVisible({ timeout: 30_000 })
    for (let index = 0; index < 2; index += 1) {
      const button = page.getByRole("button", { name: "Run chemical curation" }).first()
      await expect(button).toBeVisible({ timeout: 30_000 })
      await button.click()
    }
    await expect(page.getByRole("button", { name: "Prepare training features" }).first()).toBeVisible({ timeout: 30_000 })
    for (let index = 0; index < 2; index += 1) {
      const button = page.getByRole("button", { name: "Prepare training features" }).first()
      await expect(button).toBeVisible({ timeout: 30_000 })
      await button.click()
    }
    const checkboxLocator = page.locator('input[type="checkbox"]')
    await expect(checkboxLocator).toHaveCount(2, { timeout: 30_000 })
    const checkboxes = await checkboxLocator.all()
    await checkboxes[0].check()
    await checkboxes[1].check()
    await page.getByRole("button", { name: "Confirm and train" }).first().click()
    await expect(page.getByText(/completed · 100%/i)).toBeVisible({ timeout: 90_000 })
    await page.getByRole("button", { name: "Approve" }).first().click()
    await page.getByRole("button", { name: "Approve deployment" }).first().click()
    await page.getByRole("link", { name: "Open Playground" }).first().click()
    await expect(page.getByRole("heading", { name: "Approved QSAR Playground" })).toBeVisible()
    await expect(page.getByLabel("Target identity for pooled model")).toBeVisible()
    await page.getByLabel("Target identity for pooled model").selectOption("P12345")
    await page.getByRole("button", { name: "Run prediction" }).click()
    await expect(page.getByText(/Prediction results/i)).toBeVisible({ timeout: 30_000 })
  })
})
