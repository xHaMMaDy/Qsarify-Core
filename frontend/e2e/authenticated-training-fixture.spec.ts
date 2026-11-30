import { expect, test } from "@playwright/test"

type Json = Record<string, unknown>

async function adminRequest(base: string, key: string, path: string, method: string, body?: unknown) {
  const url = path.startsWith("../") ? `${base}/${path.slice(3)}` : `${base}/rest/v1/${path}`
  const response = await fetch(url, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`fixture ${method} ${path} failed: ${response.status}`)
  return payload
}

test.describe("authenticated workspace downstream fixture", () => {
  test.setTimeout(180_000)

  test("fixture-labelled dataset reaches durable training, deployment, and prediction", async ({ page }) => {
    test.skip(!process.env.E2E_EMAIL || !process.env.E2E_PASSWORD || !process.env.E2E_SUPABASE_URL || !process.env.E2E_SERVICE_ROLE_KEY, "temporary beta fixture was not supplied")
    const base = process.env.E2E_SUPABASE_URL!
    const key = process.env.E2E_SERVICE_ROLE_KEY!
    const userId = process.env.E2E_USER_ID!
    const run = ((await adminRequest(base, key, "ti_runs", "POST", {
      user_id: userId,
      question: "Fixture-labelled QSAR workspace verification",
      input_type: "free_text",
      access_mode: "authenticated_only",
      status: "completed",
      progress_stage: "completed",
      progress_percent: 100,
      requested_sources: ["chembl"],
      ranking_weights: { biological_relevance: 0.4, evidence_quality: 0.3, qsar_readiness: 0.3 },
    })) as Array<{ id: string }>)[0]
    const report = ((await adminRequest(base, key, "ti_reports", "POST", {
      run_id: run.id,
      user_id: userId,
      report_version: "fixture-e2e-v1",
      report: { query: { question: "Fixture-labelled QSAR workspace verification" }, provenance: { sources: [] }, targets: [] },
    })) as Array<{ id: string }>)[0]
    const workspace = ((await adminRequest(base, key, "ti_workspaces", "POST", { user_id: userId, name: "Fixture E2E Workspace", status: "planned" })) as Array<{ id: string }>)[0]
    const target = ((await adminRequest(base, key, "ti_workspace_targets", "POST", {
      workspace_id: workspace.id,
      user_id: userId,
      report_id: report.id,
      target_key: "P12345",
      target_snapshot: { canonical_name: "Fixture human protein target", identifiers: { uniprot: "P12345", chembl_target: "CHEMBL999999" }, scores: { biological_relevance: 90, evidence_quality: 80, qsar_readiness: 75 } },
    })) as Array<{ id: string }>)[0]
    await adminRequest(base, key, "ti_study_plans", "POST", { workspace_id: workspace.id, user_id: userId, status: "edited", current_version: 1 })
    const studyPlan = { architecture: "separate_models", task_types: ["classification"], endpoint_policy: { compatible_groups: [{ endpoints: ["IC50"], units: ["nM"] }], incompatible_combinations: ["IC50 with Ki"], pactivity_conversion: { allowed: false } }, target_encoding: "none", candidate_models: ["random_forest", "extra_trees"], split_strategy: "scaffold_disjoint", applicability_domain: { method: "morgan_tanimoto" }, warnings: ["Fixture-labelled rows; not a production scientific result."], rationale: ["Fixture-only UI/integration verification."], estimated_runtime_minutes: 1, confidence: 1, requires_user_confirmation: true }
    const planRow = ((await adminRequest(base, key, `ti_study_plans?workspace_id=eq.${workspace.id}&select=id`, "GET")) as Array<{ id: string }>)[0]
    await adminRequest(base, key, "ti_study_plan_versions", "POST", { study_plan_id: planRow.id, user_id: userId, version_number: 1, plan: studyPlan, user_edits: {}, provider_route: { source: "fixture" } })
    const smiles = ["CCO", "CCN", "CCC", "CCCl", "CCBr", "C1CCCCC1", "c1ccccc1", "COC", "CNC", "CC(=O)O"]
    const records = smiles.map((value, index) => ({ smiles: value, pIC50: 5 + index / 10, bioactivity_class: index % 2 ? "Active" : "Inactive", target_identity: "P12345", scaffold: `fixture-scaffold-${index}` }))
    await adminRequest(base, key, "ti_training_datasets", "POST", { workspace_id: workspace.id, workspace_target_id: target.id, user_id: userId, dataset_version: 1, status: "collected", collection_config: { source: "fixture_e2e", clearly_labelled_fixture: true }, record_count: records.length, records })

    const dialogs: string[] = []
    page.on("dialog", async (dialog) => { dialogs.push(dialog.type()); await dialog.accept() })
    await page.goto("/login")
    await page.locator("#email").fill(process.env.E2E_EMAIL!)
    await page.locator("#password").fill(process.env.E2E_PASSWORD!)
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 20_000 })
    await page.goto("/TargetModelingWorkspace")
    const workspaceProbe = await page.evaluate(async () => {
      const response = await fetch("/api/target-intelligence/workspaces")
      return { status: response.status, body: await response.json() }
    })
    console.log(`workspace_probe_status=${workspaceProbe.status} error=${workspaceProbe.body.error || "none"}`)
    expect(workspaceProbe.status).toBe(200)
    await expect(page.getByText("Dataset v1")).toBeVisible({ timeout: 30_000 })
    await page.getByRole("button", { name: "Run chemical curation" }).click()
    await expect(page.getByRole("button", { name: "Prepare training features" })).toBeVisible({ timeout: 30_000 })
    await page.getByRole("button", { name: "Prepare training features" }).click()
    await expect(page.getByRole("button", { name: "Confirm and train" })).toBeVisible({ timeout: 30_000 })
    await page.getByRole("button", { name: "Confirm and train" }).click()
    await expect(page.getByText(/completed · 100%/i)).toBeVisible({ timeout: 90_000 })
    await expect(page.getByText("Model candidates and review", { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText("mcc:", { exact: false }).first()).toBeVisible()
    await expect(page.getByText("balanced_accuracy:", { exact: false }).first()).toBeVisible()
    await expect(page.getByText("roc_auc:", { exact: false }).first()).toBeVisible()
    await expect(page.getByText("pr_auc:", { exact: false }).first()).toBeVisible()
    await expect(page.getByText("f1:", { exact: false }).first()).toBeVisible()
    await expect(page.getByText("AD mean similarity:", { exact: false }).first()).toBeVisible()
    await page.getByText("Model candidates and review", { exact: true }).evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest" }))
    await page.screenshot({ path: "docs/target-intelligence/visual-review/workspace-model-review-classification.png", fullPage: true })
    await expect(page.getByRole("button", { name: "Approve" }).first()).toBeVisible()
    await page.getByRole("button", { name: "Approve" }).first().click()
    await expect(page.getByRole("button", { name: "Approve deployment" }).first()).toBeVisible()
    const deploymentResponsePromise = page.waitForResponse((response) => response.url().includes("/api/target-intelligence/workspaces/") && response.url().endsWith("/deployments") && response.request().method() === "POST", { timeout: 30_000 })
    await page.getByRole("button", { name: "Approve deployment" }).first().click()
    const deploymentResponse = await deploymentResponsePromise
    const deployed = (await deploymentResponse.json()).deployment as { id: string; workspace_id: string; artifact_id: string; task_type: string; architecture: string; model_family: string; target_vocabulary: string[]; model_card: Json; artifact_sha256: string; artifact_size_bytes: number }
    expect(deploymentResponse.status()).toBe(201)
    const rollbackTarget = ((await adminRequest(base, key, "ti_model_deployments", "POST", {
      workspace_id: deployed.workspace_id,
      artifact_id: deployed.artifact_id,
      user_id: userId,
      deployment_version: 2,
      name: "Fixture rollback target",
      status: "deactivated",
      task_type: deployed.task_type,
      architecture: deployed.architecture,
      model_family: deployed.model_family,
      target_vocabulary: deployed.target_vocabulary,
      model_card: deployed.model_card,
      artifact_sha256: deployed.artifact_sha256,
      artifact_size_bytes: deployed.artifact_size_bytes,
      deployment_config: { source: "fixture_e2e_rollback" },
    })) as Array<{ id: string }>)[0]
    const rollback = await page.evaluate(async ({ currentId, targetId }) => {
      const response = await fetch(`/api/target-intelligence/deployments/${currentId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "rollback", target_deployment_id: targetId }) })
      return { status: response.status, body: await response.json() }
    }, { currentId: deployed.id, targetId: rollbackTarget.id })
    expect(rollback.status).toBe(200)
    expect(rollback.body.deployment.id).toBe(rollbackTarget.id)
    await expect(page.getByRole("link", { name: "Open Playground" }).first()).toBeVisible({ timeout: 30_000 })
    await page.getByRole("link", { name: "Open Playground" }).first().click()
    await expect(page.getByRole("heading", { name: "Approved QSAR Playground" })).toBeVisible()
    await page.getByRole("button", { name: "Run prediction" }).click()
    await expect(page.getByText(/Prediction results/i)).toBeVisible({ timeout: 30_000 })
    await page.screenshot({ path: "docs/target-intelligence/visual-review/model-playground-fixture-deployed.png", fullPage: false })
    await page.getByRole("tab", { name: "Bulk prediction" }).click()
    await page.getByLabel("Bulk compound SMILES").fill("CCO\nCCN")
    await page.getByRole("button", { name: "Run prediction" }).click()
    await expect(page.getByText("2 rows")).toBeVisible({ timeout: 30_000 })
    expect(dialogs).toContain("confirm")
  })
})
