// From frontend: node --test __tests__/workspace-publication-reads.test.cjs
const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const ts = require("typescript")
const { createClient } = require("@supabase/supabase-js")

function load(file, mocks = {}) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  const exports = {}
  new Function("exports", "require", outputText)(exports, name => mocks[name] || require(name))
  return exports
}

const publication = load("lib/workspace-publication.ts")
const responses = load("lib/target-intelligence/api-response.ts")
const contracts = load("lib/target-intelligence/workspace-contracts.ts")
const api = "app/api/target-intelligence/workspaces/"
const uuid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0")
const owner = uuid(1), workspace = uuid(2), other = uuid(3)
const early = "2026-01-01T00:00:00Z", late = "2026-01-02T00:00:00Z"
const study = { id: workspace, user_id: owner, status: "draft", last_activity_at: late, deleted_at: null }
const success = {
  id: uuid(4), user_id: owner, workspace_id: workspace, parent_run_id: null, execution_scope: "single",
  architecture: "separate_models", task_type: "classification", model_names: ["random_forest"], dataset_ids: [uuid(5)],
  status: "completed", progress_stage: "completed", progress_percent: 100, attempt_count: 0, max_attempts: 3,
  cancel_requested: false, artifact_ids: [uuid(6)], result_summary: { metrics: { mcc: 0, auc: null } },
  warnings: [], last_error: null, queued_at: early, created_at: early,
}
const failed = {
  ...success, id: uuid(7), status: "failed", progress_stage: "failed", attempt_count: 1,
  last_error: "Publication failed", warnings: [{ code: "training_failure" }], queued_at: late,
}
const child = {
  ...success, id: uuid(8), parent_run_id: failed.id, execution_scope: "separate_child", created_at: late, queued_at: late,
}
function candidate(source, id) {
  return {
    id, user_id: owner, workspace_id: workspace, training_run_id: source.id,
    architecture: source.architecture, task_type: source.task_type, model_family: source.model_names[0],
    workspace_target_id: source.architecture === "separate_models" ? uuid(15) : null,
    status: "ready_for_review", model_card: { training_run_id: source.parent_run_id || source.id }, created_at: early,
  }
}

function pairedRun() {
  const parent = {
    ...success, id: uuid(20), status: "ready_for_review", execution_scope: "parent", architecture: "both",
    dataset_ids: [uuid(5), uuid(16)], attempt_count: 2, queued_at: late, artifact_ids: [uuid(21), uuid(22)],
    result_summary: { metrics: { mcc: -0.4 } },
  }
  const separate = {
    ...child, id: uuid(23), parent_run_id: parent.id, dataset_ids: parent.dataset_ids, attempt_count: 1, artifact_ids: [],
  }
  const pooled = { ...separate, id: uuid(24), execution_scope: "pooled_child", architecture: "pooled_multitarget" }
  const artifacts = [candidate(separate, uuid(21)), candidate(pooled, uuid(22))]
  return { parent, separate, pooled, artifacts }
}

// Exercise the Next handlers and Supabase query builders. Only the database
// transport and authenticated session are simulated. Project selected columns
// so requesting extra fields from the database cannot silently change the API.
function fixture(runs, tables = {}, { user = { id: owner }, failTrainingBatch } = {}) {
  const rows = { ti_workspaces: [study], ti_training_runs: runs, ...tables }
  let trainingBatch = 0
  async function transport(input, init) {
    assert.equal(init.method, "GET")
    const url = new URL(input)
    const query = url.searchParams
    const table = url.pathname.split("/").at(-1)
    if (rows[table] === null || (table === "ti_training_runs" && ++trainingBatch === failTrainingBatch)) {
      return Response.json({ message: "unavailable" }, { status: 500 })
    }
    const matches = (rows[table] || []).filter(row => [...query].every(([key, value]) => {
      if (["order", "select", "offset", "limit"].includes(key)) return true
      if (value === "is.null") return row[key] === null
      if (value === "not.is.null") return row[key] !== null
      if (value.startsWith("eq.")) return row[key] === value.slice(3)
      if (value.startsWith("in.")) return value.slice(4, -1).split(",").includes(row[key])
      throw new Error("Unexpected filter " + value)
    }))
    for (const term of (query.get("order") || "").split(",").reverse()) {
      const [key, direction] = term.split(".")
      if (key) matches.sort((a, b) => a[key].localeCompare(b[key]) * (direction === "desc" ? -1 : 1))
    }
    const start = Number(query.get("offset"))
    const limit = Math.min(Number(query.get("limit") || 100), 100)
    const keys = query.get("select").split(",")
    return Response.json(matches.slice(start, start + limit).map(row => Object.fromEntries(keys.map(key => [key, row[key]]))))
  }
  const supabase = createClient("https://fixture.invalid", "synthetic", {
    global: { fetch: transport }, auth: { persistSession: false, autoRefreshToken: false },
  })
  supabase.auth.getUser = async () => ({ data: { user } })
  const mocks = {
    "@/lib/workspace-publication": publication,
    "@/lib/supabase/server": { createClient: async () => supabase },
    "@/lib/target-intelligence/api-response": responses,
    "@/lib/target-intelligence/workspace-contracts": contracts,
    "@/lib/target-intelligence/workspace-server": {
      getAuthenticatedContext: async () => ({ supabase, user }),
      getWorkspaceAccess: async () => ({ access: { supabase, user, role: "owner" } }),
      isWorkspaceV2Enabled: async () => true,
      targetDisplayName: snapshot => snapshot.name,
    },
  }
  const detail = load(api + "[workspaceId]/training-runs/[runId]/route.ts", mocks)
  const list = load(api + "route.ts", mocks)
  const collection = route => load(api + "[workspaceId]/" + route + "/route.ts", mocks)
    .GET(null, { params: Promise.resolve({ workspaceId: workspace }) })
  return {
    detail: (runId, workspaceId = workspace) => detail.GET(null, { params: Promise.resolve({ runId, workspaceId }) }),
    training: () => collection("training-runs"),
    history: () => collection("artifacts"),
    list: () => list.GET(),
  }
}

async function checkPublication(f, row, ids, summary) {
  const detail = await f.detail(row.id)
  const training = await f.training()
  const history = await f.history()
  assert.deepEqual([detail.status, training.status, history.status], [200, 200, 200])
  const listed = (await training.json()).runs.find(run => run.id === row.id)
  const reviewed = (await history.json()).artifacts.filter(item => item.root_run_id === row.id)
  assert.deepEqual([listed.artifact_ids, listed.result_summary], [ids, summary])
  assert.deepEqual(reviewed.map(item => [item.id, item.attempt_count]), ids.map(id => [id, row.attempt_count]))
  const { user_id, parent_run_id, execution_scope, ...expected } = row
  assert.deepEqual(await detail.json(), { run: { ...expected, artifact_ids: ids, result_summary: summary } })
}

test("Study list uses the latest queued root per Study, including retries and shared Studies", async () => {
  const shared = { ...study, id: other, user_id: uuid(9), last_activity_at: early }
  const retry = { ...failed, architecture: "both", execution_scope: "parent", attempt_count: 2 }
  const newerCreation = { ...success, created_at: "2026-01-01T12:00:00Z", queued_at: "2026-01-01T12:00:00Z" }
  const response = await fixture([
    child, newerCreation, retry, { ...success, id: uuid(10), workspace_id: other, user_id: shared.user_id },
    { ...child, id: uuid(11), parent_run_id: null, workspace_id: uuid(12) },
    { ...child, id: uuid(14), execution_scope: "single", workspace_id: uuid(12) },
  ], {
    ti_workspaces: [shared, study, { ...study, id: uuid(12), last_activity_at: early }],
    ti_workspace_members: [{ workspace_id: other, user_id: owner, role: "editor", accepted_at: early, revoked_at: null }],
    ti_training_datasets: [{ workspace_id: workspace, status: "ready_for_training", created_at: late }],
    ti_model_deployments: [{ workspace_id: workspace, status: "active", created_at: early }],
    ti_workspace_targets: [{ workspace_id: workspace, id: uuid(13), target_snapshot: { name: "Target" }, created_at: early }],
  }).list()
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(response.headers.get("x-request-id"), body.request_id)
  assert.deepEqual(body.workspaces.map(row => [row.id, row.training_status, row.role]), [
    [workspace, "failed", "owner"], [other, "completed", "editor"], [uuid(12), "not_started", "owner"],
  ])
  assert.equal(body.workspace.id, workspace)
  assert.equal(body.workspace.dataset_status, "ready_for_training")
  assert.equal(body.workspace.deployment_status, "active")
  assert.deepEqual(body.workspace.target_names, ["Target"])
  assert.equal(body.targets.length, 1)
})

test("a full page of busy Study roots cannot hide a quieter Study, and ties use ascending run ID", async () => {
  const busy = Array.from({ length: 105 }, (_, index) => ({ ...success, id: uuid(100 + index), queued_at: late, created_at: late }))
  const response = await fixture([...busy, failed, { ...success, workspace_id: other }], {
    ti_workspaces: [study, { ...study, id: other, last_activity_at: early }],
  }).list()
  const body = await response.json()
  assert.deepEqual(body.workspaces.map(row => row.training_status), ["failed", "completed"])
})

test("Study list marks all training statuses unavailable when the first batch fails", async () => {
  const response = await fixture([success], {
    ti_workspaces: [study, { ...study, id: other }],
  }, { failTrainingBatch: 1 }).list()
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.workspace.training_status, "unavailable")
  assert.deepEqual(body.workspaces.map(row => row.training_status), ["unavailable", "unavailable"])
})

test("a later training outage preserves resolved roots and leaves only unresolved Studies unavailable", async () => {
  const empty = uuid(12)
  const tables = { ti_workspaces: [study, { ...study, id: other }, { ...study, id: empty }] }
  const busy = Array.from({ length: 100 }, (_, i) => ({ ...success, id: uuid(100 + i), queued_at: late }))
  const runs = [failed, ...busy, { ...success, workspace_id: other }]
  const response = await fixture(runs, tables, { failTrainingBatch: 2 }).list()
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.workspace.training_status, "failed")
  assert.deepEqual(body.workspaces.map(row => [row.id, row.training_status]), [
    [workspace, "failed"], [other, "unavailable"], [empty, "unavailable"],
  ])
  const recovered = await (await fixture(runs, tables).list()).json()
  assert.deepEqual(recovered.workspaces.map(row => [row.id, row.training_status]), [
    [workspace, "failed"], [other, "completed"], [empty, "not_started"],
  ])
})

test("Study list keeps the 100-Study cap, successful empty training lookup and empty envelope", async () => {
  const studies = Array.from({ length: 101 }, (_, i) => ({ ...study, id: uuid(1000 + i) }))
  const response = await fixture([], { ti_workspaces: studies }).list()
  assert.equal(response.status, 200)
  const { workspaces } = await response.json()
  assert.equal(workspaces.length, 100)
  assert.ok(workspaces.every(row => row.training_status === "not_started"))
  const empty = await fixture([], { ti_workspaces: [] }).list()
  const { request_id, ...body } = await empty.json()
  assert.equal(request_id, empty.headers.get("x-request-id"))
  assert.deepEqual(body, { workspaces: [], workspace: null, targets: [], workspace_v2: true })
})

test("failed owner detail retains diagnostics and drops stale publication fields", async () => {
  const response = await fixture([failed]).detail(failed.id)
  assert.equal(response.status, 200)
  const { user_id, parent_run_id, execution_scope, ...expected } = failed
  assert.deepEqual(await response.json(), { run: { ...expected, artifact_ids: [], result_summary: {} } })
})

test("cancelled, in-flight retry, expired, child and unverified publications have no output", async () => {
  for (const row of [
    { ...success, status: "cancelled" }, { ...success, cancel_requested: true }, { ...success, status: "expired" },
    { ...success, status: "queued", attempt_count: 2 }, { ...success, status: "training", attempt_count: 2 },
    child, { ...child, execution_scope: "pooled_child", architecture: "pooled_multitarget" },
    { ...success, artifact_ids: [uuid(6), uuid(6)] }, { ...success, artifact_ids: [] },
    { ...success, attempt_count: 2, result_summary: { attempt_count: 1, groups: ["stale"] } },
  ]) {
    const response = await fixture([row], { ti_model_artifacts: [candidate(row, uuid(6))] }).detail(row.id)
    const { run } = await response.json()
    assert.equal(run.status, row.status)
    assert.equal(run.attempt_count, row.attempt_count)
    assert.deepEqual([run.artifact_ids, run.result_summary], [[], {}], row.status)
  }
})

test("owner detail agrees with Training and Candidate Review for mismatched, partial and matched attempts", async () => {
  const { parent, separate, pooled, artifacts } = pairedRun()
  const f = fixture([parent, separate, pooled], { ti_model_artifacts: artifacts })
  await checkPublication(f, parent, [], {})
  separate.attempt_count = 2
  await checkPublication(f, parent, [artifacts[0].id], {})
  pooled.attempt_count = 2
  await checkPublication(f, parent, parent.artifact_ids, parent.result_summary)
})

test("failed and cancelled retries preserve explicit history, then only fresh IDs publish for attempt 3", async () => {
  const { parent, separate, pooled, artifacts } = pairedRun()
  artifacts.push(candidate(success, uuid(6)))
  const f = fixture([success, parent, separate, pooled], { ti_model_artifacts: artifacts })
  for (const status of ["queued", "failed", "cancelled"]) {
    parent.status = status
    await checkPublication(f, parent, [], {})
    await checkPublication(f, success, success.artifact_ids, success.result_summary)
  }
  for (const row of [parent, separate, pooled]) Object.assign(row, { attempt_count: 3, status: "queued", artifact_ids: [], result_summary: {} })
  await checkPublication(f, parent, [], {})
  separate.status = pooled.status = "completed"
  const fresh = [candidate(separate, uuid(30)), candidate(pooled, uuid(31))]
  for (const item of fresh) item.model_card.attempt_count = 3
  artifacts.push(...fresh)
  Object.assign(parent, { status: "ready_for_review", artifact_ids: fresh.map(item => item.id),
    result_summary: { attempt_count: 3, metrics: { mcc: 0 } } })
  await checkPublication(f, parent, parent.artifact_ids, parent.result_summary)
  await checkPublication(f, success, success.artifact_ids, success.result_summary)
})

test("unavailable artifact reads withhold output while retaining the owner detail envelope", async () => {
  const response = await fixture([success], { ti_model_artifacts: null }).detail(success.id)
  assert.equal(response.status, 200)
  const { user_id, parent_run_id, execution_scope, ...expected } = success
  assert.deepEqual(await response.json(), { run: { ...expected, artifact_ids: [], result_summary: {} } })
})

test("owner detail still checks authentication, ID syntax, Study, owner and database errors", async () => {
  const f = fixture([success, { ...failed, user_id: uuid(50) }])
  assert.equal((await f.detail("invalid")).status, 400)
  assert.equal((await f.detail(success.id, other)).status, 404)
  assert.equal((await f.detail(failed.id)).status, 404)
  assert.equal((await fixture(null).detail(success.id)).status, 500)
  const signedOut = fixture([success], {}, { user: null })
  assert.equal((await signedOut.detail(success.id)).status, 401)
  assert.equal((await signedOut.list()).status, 401)
})
