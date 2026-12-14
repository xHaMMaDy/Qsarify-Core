// From frontend: node --test __tests__/workspace-publication.test.cjs
// No server or credentials. Exercise real Next handlers, Supabase query builders
// with an in-memory REST transport, and React panels in offline browser contexts.
const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const ts = require("typescript")
const { createClient } = require("@supabase/supabase-js")
const { chromium } = require("@playwright/test")

const root = path.resolve(__dirname, "..")
const api = "app/api/target-intelligence/workspaces/[workspaceId]/"
function compile(file) {
  return ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  }).outputText
}
function moduleFor(file, mocks = {}, fetch = () => assert.fail("Unexpected upstream")) {
  const output = {}
  new Function("exports", "require", "fetch", compile(file))(output, name => mocks[name] || require(name), fetch)
  return output
}
const contract = moduleFor("lib/workspace-publication.ts")
const uuid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0")
const workspaceId = uuid(1), owner = uuid(2), runId = uuid(3), artifactId = uuid(4)
const target = uuid(5)
const base = {
  id: runId, workspace_id: workspaceId, user_id: owner, parent_run_id: null, execution_scope: "single",
  status: "ready_for_review", attempt_count: 1, max_attempts: 3, cancel_requested: false,
  task_type: "classification", architecture: "separate_models", artifact_ids: [artifactId],
  created_at: "2026-01-01T00:00:00Z", expires_at: "2099-01-01T00:00:00Z",
  model_names: ["random_forest"], progress_stage: "ready_for_review", progress_percent: 100, result_summary: {},
}
const candidate = {
  id: artifactId, workspace_id: workspaceId, user_id: owner, training_run_id: runId,
  workspace_target_id: target, status: "ready_for_review", model_family: "random_forest",
  task_type: "classification", architecture: "separate_models", model_card: { training_run_id: runId },
  metrics: { mcc: 0 }, created_at: base.created_at,
}
function both() {
  const parent = { ...base, architecture: "both", execution_scope: "parent", artifact_ids: [artifactId, uuid(9)] }
  const separate = { ...base, id: uuid(6), parent_run_id: runId, execution_scope: "separate_child", artifact_ids: [], status: "completed" }
  const pooled = { ...separate, id: uuid(7), execution_scope: "pooled_child", architecture: "pooled_multitarget" }
  return [parent, separate, pooled]
}
function fixture() {
  const f = {
    role: "owner", calls: [], writes: [], user: owner,
    tables: { ti_training_runs: [structuredClone(base)], ti_model_artifacts: [structuredClone(candidate)] },
  }
  async function transport(input, init) {
    const url = new URL(input)
    const table = url.pathname.split("/").at(-1)
    const rows = f.tables[table] ||= []
    const fields = url.searchParams
    const body = init.body && JSON.parse(init.body)
    const operation = { table, fields, body, method: init.method }
    f.before?.(operation)
    let matches = rows.filter(row => [...fields].every(([key, filter]) => {
      if (["select", "order", "offset", "limit"].includes(key)) return true
      if (filter.startsWith("eq.")) return String(row[key]) === filter.slice(3)
      if (filter.startsWith("cs.")) return Object.entries(JSON.parse(filter.slice(3))).every(([k, v]) => row[key]?.[k] === v)
      if (filter.startsWith("in.")) return filter.slice(4, -1).split(",").includes(row[key])
      if (filter === "is.null") return row[key] === null
      if (filter.startsWith("gte.")) return row[key] >= filter.slice(4)
      throw Error("Unexpected filter " + key + filter)
    }))
    const count = matches.length
    if (init.method === "PATCH") {
      f.writes.push(operation)
      for (const row of matches) Object.assign(row, body)
    } else if (init.method === "POST") {
      matches = Array.isArray(body) ? body : [{ id: uuid(123), ...body }]
      rows.push(...matches)
      f.writes.push(operation)
    }
    const offset = Number(fields.get("offset") || 0)
    matches = matches.slice(offset, offset + Number(fields.get("limit") || matches.length))
    f.after?.(operation)
    const select = fields.get("select")
    if (select && select !== "*") matches = matches.map(row => Object.fromEntries(select.split(",").map(key => [key, row[key]])))
    const headers = { "Content-Range": "0-0/" + count }
    if (init.method === "HEAD") return new Response(null, { headers })
    const single = new Headers(init.headers).get("accept")?.includes("vnd.pgrst.object")
    return Response.json(single ? matches[0] || null : matches, { headers })
  }
  const db = createClient("https://fixture.invalid", "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: transport },
  })
  const access = {
    getWorkspaceAccess: async (id, roles) => id !== workspaceId || (roles && !roles.includes(f.role)) ? { status: 403 } :
      { access: { supabase: db, role: f.role, user: { id: f.user }, workspace: { id } } },
    getAuthenticatedContext: async () => ({ supabase: db, user: { id: f.user } }),
    isWorkspaceV2Enabled: async () => true, recordWorkspaceAudit: async () => {},
  }
  const mocks = {
    "@/lib/workspace-publication": contract,
    "@/lib/target-intelligence/workspace-server": access,
    "@/lib/target-intelligence/workspace-contracts": {},
    "@/lib/target-intelligence/api-response": moduleFor("lib/target-intelligence/api-response.ts"),
    "@/lib/flask-proxy": { getFlaskHeaders: async () => ({}), getFlaskUrl: value => value },
  }
  async function upstream(url, options) {
    f.calls.push({ url, body: options.body && JSON.parse(options.body) })
    f.onValidate?.()
    return Response.json({ artifact_id: artifactId, workspace_id: workspaceId, architecture: candidate.architecture,
      task_type: candidate.task_type, model_family: candidate.model_family, ...f.validation })
  }
  f.request = async (route, method = "GET", body, params = {}, headers = {}) => {
    const handler = moduleFor(api + (route && route + "/") + "route.ts", mocks, upstream)[method]
    const req = new Request("https://fixture.invalid/?kind=manifest", { method, headers, body: JSON.stringify(body) })
    const response = await handler(req, { params: Promise.resolve({ runId, workspaceId, artifactId, ...params }) })
    return { status: response.status, data: await response.json() }
  }
  f.act = (action, attempt_count = 1, id = runId) =>
    f.request("training-runs/[runId]/" + action, "POST", { attempt_count }, { runId: id })
  return f
}
const download = "artifacts/[artifactId]/download"
const review = { artifact_id: artifactId, status: "approved" }
const deploy = { artifact_id: artifactId, confirm_deployment: true }

test("single and both scopes require matching publication, owner, target and attempt", () => {
  const runs = both()
  for (const [index, item] of [
    [1, { ...candidate, training_run_id: uuid(6) }],
    [2, { ...candidate, id: uuid(9), training_run_id: uuid(7), architecture: "pooled_multitarget", workspace_target_id: null }],
  ]) {
    const proof = (changes = {}, parent = {}, child = {}) => contract.publication(workspaceId,
      { ...item, ...changes }, new Map([[runId, { ...runs[0], ...parent }], [runs[index].id, { ...runs[index], ...child }]]))
    assert.deepEqual(proof(), { root_run_id: runId, attempt_count: 1 })
    for (const change of [{ id: uuid(99) }, { workspace_id: uuid(99) }, { user_id: uuid(99) }, { status: "disabled" },
      { workspace_target_id: index === 1 ? null : target }, { model_card: { training_run_id: uuid(99) } },
      { model_card: { attempt_count: 2 } }, { training_run_id: runId }, { model_card: { architecture: "both" } }])
      assert.equal(proof(change), null)
    for (const change of [{ cancel_requested: true }, { attempt_count: 2 }, { status: "failed" }, { user_id: uuid(99) },
      { workspace_id: uuid(99) }, { task_type: "regression" }, { execution_scope: "single" },
      { model_names: ["other"] }, { dataset_ids: [uuid(99)] }]) {
      assert.equal(proof({}, change), null)
      assert.equal(proof({}, {}, change), null)
    }
    for (const ids of [[], null, [item.id, item.id], [null, item.id]]) assert.equal(proof({}, { artifact_ids: ids }), null)
    const group = { architecture: item.architecture, workspace_target_id: item.workspace_target_id, task_type: item.task_type,
      candidates: { random_forest: { artifact_id: item.id } } }
    assert.ok(proof({}, { result_summary: { groups: [group] } }))
    assert.equal(proof({}, { result_summary: { attempt_count: 2, groups: [group] } }), null)
    group.candidates.random_forest.artifact_id = uuid(99)
    assert.equal(proof({}, { result_summary: { groups: [group] } }), null)
  }
})

function legacyFixture(status = "ready_for_review") {
  const f = fixture()
  const [parent, separate, pooled] = f.tables.ti_training_runs = both()
  Object.assign(parent, { status, attempt_count: 2, configuration_snapshot: { idempotency_key: "saved" },
    result_summary: { metrics: { mcc: 0 } } })
  f.tables.ti_model_artifacts = [
    { ...candidate, training_run_id: separate.id },
    { ...candidate, id: uuid(9), training_run_id: pooled.id, architecture: pooled.architecture, workspace_target_id: null },
  ]
  return f
}

test("Training and replay count only the same verified IDs as history, including off-page children", async () => {
  const f = legacyFixture()
  const [parent, separate, pooled] = f.tables.ti_training_runs
  const training = async () => (await f.request("training-runs")).data.runs[0]
  const replay = async () => (await f.request("training-runs", "POST", {
    confirm_training: true, dataset_ids: [uuid(21)], task_type: base.task_type, architecture: "both", model_names: base.model_names,
  }, {}, { "Idempotency-Key": "saved" })).data.run
  const history = async () => (await f.request("artifacts")).data.artifacts.map(row => row.id)
  for (const run of [await training(), await replay()]) {
    assert.deepEqual(run.artifact_ids, [])
    assert.equal(run.publication_unverified, true)
    assert.deepEqual(run.result_summary, {})
  }
  assert.deepEqual(await history(), [])
  assert.equal((await f.request(download)).status, 404)
  assert.equal((await f.request("artifacts", "PATCH", review)).status, 404)
  assert.equal(f.calls.length + f.writes.length, 0)
  f.tables.ti_training_runs.splice(1, 0, ...Array.from({ length: 50 }, (_, i) =>
    ({ ...base, id: uuid(100 + i), status: "failed" })))
  separate.attempt_count = 2
  assert.deepEqual((await training()).artifact_ids, [artifactId])
  assert.deepEqual((await training()).artifact_ids, await history())
  assert.deepEqual((await training()).result_summary, {})
  pooled.attempt_count = 2
  for (const run of [await training(), await replay()]) {
    assert.deepEqual(run.artifact_ids, parent.artifact_ids)
    assert.deepEqual(run.artifact_ids, await history())
    assert.deepEqual(run.result_summary, parent.result_summary)
  }
  assert.equal((await f.request(download)).status, 200)
  f.tables.ti_model_artifacts[0].model_card = { attempt_count: 1 }
  assert.deepEqual((await training()).artifact_ids, [uuid(9)])
  f.before = ({ table }) => { if (table === "ti_model_artifacts") throw Error("offline") }
  assert.deepEqual((await training()).artifact_ids, [])
  assert.equal((await training()).publication_unverified, true)
})

test("Training verifies more than one batch and never credits another root's publication", async () => {
  const f = fixture()
  const ids = Array.from({ length: 101 }, (_, i) => uuid(300 + i))
  f.tables.ti_training_runs[0].artifact_ids = ids
  f.tables.ti_training_runs.push({ ...base, id: uuid(55), artifact_ids: [ids[0]] })
  f.tables.ti_model_artifacts = ids.map(id => ({ ...candidate, id }))
  const [run, other] = (await f.request("training-runs")).data.runs
  assert.deepEqual(run.artifact_ids, ids)
  assert.deepEqual(other.artifact_ids, [])
})

test("history A survives failed B, orphan pages, and successful C of the same family", async () => {
  const f = fixture()
  const b = { ...base, id: uuid(10), status: "failed", result_summary: { groups: ["stale"] } }
  f.tables.ti_training_runs.unshift(b)
  for (let i = 0; i < 101; ++i) f.tables.ti_model_artifacts.unshift({ ...candidate, id: uuid(i + 100), training_run_id: b.id })
  const history = async () => (await f.request("artifacts")).data.artifacts
  const a = await history()
  assert.deepEqual(a.map(row => row.id), [artifactId])
  assert.equal(a[0].root_run_id, runId)
  assert.equal("user_id" in a[0], false)
  const failed = (await f.request("training-runs")).data.runs[0]
  assert.deepEqual(failed.artifact_ids, [])
  assert.deepEqual(failed.result_summary, {})
  const summary = (await f.request("")).data.summary
  assert.equal(summary.model_candidate_count, 1)
  assert.equal(summary.latest_training_status, "failed")
  assert.equal(summary.training_run_count, 2)
  f.tables.ti_training_runs.unshift({ ...base, id: uuid(11), artifact_ids: [uuid(12)] })
  f.tables.ti_model_artifacts.unshift({ ...candidate, id: uuid(12), training_run_id: uuid(11), model_card: {} })
  assert.deepEqual((await history()).map(row => row.id), [uuid(12), artifactId])
  assert.equal((await f.request(download)).status, 200)
  assert.match(f.calls[0].url, /kind=manifest/)
  assert.equal((await f.request("artifacts", "PATCH", review)).status, 200)
  assert.equal((await f.request("deployments", "POST", deploy)).status, 201)
  assert.equal(f.tables.ti_model_deployments[0].artifact_id, artifactId)
})

test("cached actions never authorize an unpublished or mismatched candidate", async () => {
  for (const change of [{ status: "failed" }, { artifact_ids: [] }, { user_id: uuid(95) }, { cancel_requested: true }]) {
    const f = fixture()
    Object.assign(f.tables.ti_training_runs[0], change)
    assert.deepEqual((await f.request("artifacts")).data.artifacts, [])
    assert.equal((await f.request("artifacts", "PATCH", review)).status, 404)
    f.tables.ti_model_artifacts[0].status = "approved"
    assert.equal((await f.request(download)).status, 404)
    assert.equal((await f.request("deployments", "POST", deploy)).status, 409)
    assert.equal(f.calls.length + f.writes.length, 0)
  }
})

test("unavailable provenance, stale approvals and changed permissions fail closed", async () => {
  const f = fixture()
  f.before = ({ table }) => { if (table === "ti_training_runs") throw Error("offline") }
  assert.equal((await f.request("artifacts")).status, 500)
  assert.equal((await f.request("artifacts", "PATCH", review)).status, 404)
  assert.equal((await f.request(download)).status, 404)
  f.tables.ti_model_artifacts[0].status = "approved"
  assert.equal((await f.request("deployments", "POST", deploy)).status, 409)
  assert.equal(f.calls.length + f.writes.length, 0)
  f.tables.ti_model_artifacts[0].status = "ready_for_review"
  f.before = ({ method }) => { if (method === "PATCH") f.tables.ti_model_artifacts[0].status = "rejected" }
  assert.equal((await f.request("artifacts", "PATCH", review)).status, 404)
  assert.equal(f.tables.ti_model_artifacts[0].status, "rejected")
  assert.equal((await f.request("artifacts", "PATCH", { ...review, status: ["approved"] })).status, 400)
  for (const route of ["artifacts", download, "training-runs"]) {
    assert.equal((await f.request(route, "GET", undefined, { workspaceId: uuid(87) })).status, 403)
  }
})

test("both scopes need their persisted child and current root for all actions", async () => {
  for (const index of [1, 2]) {
    const f = fixture()
    const runs = f.tables.ti_training_runs = both()
    const child = runs[index]
    const item = f.tables.ti_model_artifacts[0]
    Object.assign(item, { training_run_id: child.id, architecture: child.architecture,
      workspace_target_id: index === 1 ? target : null })
    f.validation = { architecture: child.architecture }
    assert.equal((await f.request("artifacts")).data.artifacts[0].root_run_id, runId)
    child.status = "training"
    assert.equal((await f.request("artifacts", "PATCH", review)).status, 404)
    assert.equal((await f.request(download)).status, 404)
    child.status = "completed"
    assert.equal((await f.request("artifacts", "PATCH", review)).status, 200)
    assert.equal((await f.request(download)).status, 200)
    f.onValidate = () => { runs[0].artifact_ids = [] }
    assert.equal((await f.request("deployments", "POST", deploy)).status, 409)
    assert.equal(f.tables.ti_model_deployments.length, 0)
  }
})

test("shared Study roles cannot dispatch another user's attempt or deploy their artifact", async () => {
  const f = fixture()
  f.user = uuid(66)
  assert.equal((await f.request("artifacts")).data.artifacts[0].own_artifact, false)
  assert.equal((await f.request("training-runs")).data.runs[0].own_run, false)
  assert.equal((await f.request(download)).status, 404)
  f.tables.ti_model_artifacts[0].status = "approved"
  assert.equal((await f.request("deployments", "POST", deploy)).status, 409)
  f.tables.ti_training_runs[0].status = "queued"
  assert.equal((await f.act("cancel")).status, 404)
  assert.equal((await f.act("execute")).status, 409)
  f.tables.ti_training_runs[0].status = "failed"
  assert.equal((await f.act("retry")).status, 404)
  assert.equal(f.calls.length + f.writes.length, 0)
  for (const role of ["viewer", "reviewer"]) {
    f.role = role
    for (const action of ["cancel", "retry", "execute"]) assert.equal((await f.act(action)).status, 403)
  }
})

test("dispatch rejects incomplete child scopes and expired attempts", async () => {
  const f = fixture()
  const runs = f.tables.ti_training_runs = both()
  for (const row of runs) row.status = "queued"
  for (const change of [{ status: "completed" }, { attempt_count: 2 }, { cancel_requested: true },
    { expires_at: base.created_at }, { user_id: uuid(95) }, { model_names: [] }]) {
    const original = runs[1]
    runs[1] = { ...original, ...change }
    assert.equal((await f.act("execute")).status, 409)
    runs[1] = original
  }
  runs.pop()
  assert.equal((await f.act("execute")).status, 409)
  assert.equal(f.calls.length + f.writes.length, 0)
})

test("role gates and approval are independent, including while worker validation is pending", async () => {
  for (const role of ["viewer", "editor", "reviewer", "owner", "admin"]) {
    const f = fixture()
    f.role = role
    const privileged = ["owner", "admin"].includes(role)
    assert.equal((await f.request("deployments", "POST", deploy)).status, privileged ? 409 : 403)
    assert.equal((await f.request(download)).status, privileged ? 200 : 403)
    assert.equal((await f.request("artifacts", "PATCH", review)).status, privileged || role === "reviewer" ? 200 : 403)
    f.onValidate = () => { f.tables.ti_model_artifacts[0].status = "rejected" }
    assert.equal((await f.request("deployments", "POST", deploy)).status, privileged ? 409 : 403)
    assert.equal(f.tables.ti_model_deployments?.length || 0, 0)
  }
  const f = fixture()
  f.tables.ti_model_artifacts[0].status = "approved"
  f.validation = { artifact_id: uuid(95) }
  assert.equal((await f.request("deployments", "POST", deploy)).status, 409)
  assert.equal(f.writes.length, 0)
})

test("cancel and retry require current root attempt and synchronize both scopes before dispatch", async () => {
  const f = fixture()
  const runs = f.tables.ti_training_runs = both()
  for (const run of runs) Object.assign(run, {
    status: "training", progress_stage: "training", progress_percent: 66, started_at: base.created_at,
    warnings: ["old"], result_summary: { groups: ["old"] }, last_error: "old",
  })
  assert.equal((await f.act("cancel", 1, runs[1].id)).status, 409)
  assert.equal((await f.act("cancel", null)).status, 409)
  assert.equal((await f.act("cancel")).status, 200)
  assert.ok(runs.every(row => row.status === "cancelled" && row.cancel_requested && !row.artifact_ids.length))
  assert.equal((await f.act("execute")).status, 409)
  assert.equal((await f.act("retry")).status, 202)
  for (const row of runs) {
    assert.equal(row.status, "queued")
    assert.equal(row.attempt_count, 2)
    assert.equal(row.cancel_requested, false)
    assert.deepEqual(row.artifact_ids, [])
    assert.deepEqual(row.result_summary, {})
    assert.deepEqual(row.warnings, [])
    assert.equal(row.started_at, null)
    assert.equal(row.completed_at, null)
    assert.equal(row.last_error, null)
  }
  for (const action of ["cancel", "retry", "execute"]) assert.equal((await f.act(action)).status, 409)
  assert.equal((await f.act("execute", 2)).status, 200)
  assert.deepEqual(f.calls[0].body, { run_id: runId, workspace_id: workspaceId, attempt_count: 2, confirm_training: true })
  assert.equal(f.writes[0].fields.get("id"), "eq." + runId)
  assert.equal(f.writes.at(-1).fields.get("id"), "eq." + runId)
})

test("retry recovers partial preparation and lost acknowledgement, rejects mixed scopes and stale cancellation", async () => {
  const f = fixture()
  const runs = f.tables.ti_training_runs = both()
  runs[0].status = "failed"
  assert.equal((await f.act("execute")).status, 409)
  runs[2].user_id = uuid(99)
  assert.equal((await f.act("retry")).status, 409)
  assert.equal(f.writes.length, 0)
  runs[2].user_id = owner
  f.before = ({ method, fields }) => {
    if (method === "PATCH" && fields.get("id") === "eq." + runs[2].id) throw Error("offline")
  }
  assert.equal((await f.act("retry")).status, 409)
  assert.equal(runs[0].status, "failed")
  assert.equal(runs[1].attempt_count, 2)
  f.before = null
  f.after = ({ method }) => { if (method === "PATCH") throw Error("response lost") }
  assert.equal((await f.act("retry")).status, 202)
  assert.ok(runs.every(row => row.status === "queued" && row.attempt_count === 2))
  f.after = null
  f.before = ({ method }) => { if (method === "PATCH") runs[0].status = "ready_for_review" }
  assert.equal((await f.act("cancel", 2)).status, 409)
  assert.equal(runs[0].status, "ready_for_review")
  assert.equal(runs[1].status, "queued")
})

test("owner can close a legacy queue entry and retry from failed, expired or cancelled without publishing old IDs", async () => {
  for (const status of ["queued", "failed", "expired"]) {
    const f = legacyFixture(status)
    const [parent, ...children] = f.tables.ti_training_runs
    const snapshot = structuredClone(children)
    assert.equal((await f.act("execute", 2)).status, 409)
    f.user = uuid(88)
    assert.equal((await f.act("cancel", 2)).status, 404)
    assert.equal((await f.act("retry", 2)).status, 404)
    f.user = owner
    assert.equal((await f.act("retry", 1)).status, 409)
    if (status === "queued") {
      assert.equal((await f.act("retry", 2)).status, 409)
      assert.equal((await f.act("cancel", 1)).status, 409)
      assert.equal((await f.act("cancel", 2)).status, 200)
      assert.equal(parent.status, "cancelled")
      assert.deepEqual(children, snapshot)
    }
    assert.equal((await f.act("retry", 2)).status, 202)
    for (const row of [parent, ...children]) {
      assert.equal(row.attempt_count, 3)
      assert.equal(row.status, "queued")
      assert.equal(row.cancel_requested, false)
      assert.deepEqual(row.artifact_ids, [])
      assert.deepEqual(row.result_summary, {})
    }
    assert.deepEqual(f.writes.slice(-3).map(w => w.fields.get("attempt_count")), ["eq.1", "eq.1", "eq.2"])
    assert.equal(f.writes.at(-1).fields.get("id"), "eq." + runId)
    assert.equal((await f.request(download)).status, 404)
    assert.equal((await f.act("execute", 2)).status, 409)
    assert.equal((await f.act("execute", 3)).status, 200)
    assert.equal(f.calls.length, 1)
    assert.equal(f.calls[0].body.attempt_count, 3)
  }
})

test("legacy retry honors the cap and cannot adopt a child that changes attempt during preparation", async () => {
  const f = legacyFixture("failed")
  const [parent, separate, pooled] = f.tables.ti_training_runs
  parent.max_attempts = 2
  assert.equal((await f.act("retry", 2)).status, 429)
  assert.equal(f.writes.length, 0)
  parent.max_attempts = 3
  f.before = ({ method, fields }) => {
    if (method === "PATCH" && fields.get("id") === "eq." + pooled.id) pooled.attempt_count = 2
  }
  assert.equal((await f.act("retry", 2)).status, 409)
  assert.equal(parent.status, "failed")
  assert.equal(separate.attempt_count, 3)
  assert.equal(pooled.attempt_count, 2)
  assert.equal(pooled.status, "completed")
  f.before = null
  f.after = ({ method }) => { if (method === "PATCH") throw Error("lost acknowledgement") }
  assert.equal((await f.act("retry", 2)).status, 202)
  assert.ok(f.tables.ti_training_runs.every(row => row.status === "queued" && row.attempt_count === 3))
})

test("unprovable children cannot block parent cancellation or be rewritten on retry", async () => {
  for (const change of [null, { user_id: uuid(88) }, { dataset_ids: [uuid(99)] }, { workspace_id: uuid(91) },
    { execution_scope: "pooled_child" }, { attempt_count: 3 }, { attempt_count: -1 }]) {
    const f = legacyFixture("queued")
    const runs = f.tables.ti_training_runs
    if (change) Object.assign(runs[1], change)
    else runs.pop()
    const snapshot = structuredClone(runs.slice(1))
    assert.equal((await f.act("cancel", 2)).status, 200)
    assert.equal((await f.act("retry", 2)).status, 409)
    assert.equal(runs[0].status, "cancelled")
    assert.deepEqual(runs.slice(1), snapshot)
    assert.equal(f.writes.length, 1)
  }
})

test("both creation is one batch and the study summary ignores child rows", async () => {
  const f = fixture()
  f.tables.ti_training_runs = []
  f.tables.ti_training_datasets = [1, 2].map(n => ({
    id: uuid(n + 50), workspace_id: workspaceId, status: "ready_for_training", workspace_target_id: uuid(n + 60), record_count: 20,
  }))
  const response = await f.request("training-runs", "POST", {
    confirm_training: true, architecture: "both", dataset_ids: [uuid(51), uuid(52)],
    model_names: base.model_names, task_type: base.task_type,
  })
  assert.equal(response.status, 202)
  assert.equal(f.writes.length, 1)
  assert.equal(response.data.child_runs.length, 2)
  assert.ok(response.data.child_runs.every(row => row.parent_run_id === response.data.run.id))
  f.tables.ti_training_runs.reverse()[0].status = "completed"
  const summary = (await f.request("")).data.summary
  assert.equal(summary.training_run_count, 1)
  assert.equal(summary.latest_training_status, "queued")
})

function browserModule(file) {
  return "(function(exports, require) {" + compile(file) + "\nreturn exports })({}, name => window.modules[name])"
}

test("offline panels at 360, 768 and 1440 px with keyboard retry, explicit history and stale selection", async t => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  t.after(() => browser.close())
  const components = ["StudyTrainingPanel", "StudyCandidateReviewPanel", "StudyDeploymentPanel", "InAppConfirmDialog"]
  const files = components.map(name => "components/target-intelligence/" + name + ".tsx")
  const styles = await require("postcss")([require("tailwindcss")({
    ...require("../tailwind.config.js"), content: files.map(file => ({ raw: fs.readFileSync(path.join(root, file), "utf8"), extension: "tsx" })),
  })]).process("@tailwind base; @tailwind utilities;", { from: undefined })
  for (const width of [360, 768, 1440]) await t.test(String(width), async t => {
    const page = await browser.newPage({ offline: true, viewport: { width, height: 900 }, reducedMotion: "reduce" })
    t.after(() => page.context().close())
    const errors = []
    page.on("pageerror", error => errors.push(error.message))
    page.setDefaultTimeout(3500)
    await page.setContent('<div id="root" class="p-4"></div>')
    await page.addStyleTag({ content: styles.css })
    for (const [pkg, script] of [["react", "umd/react.production.min.js"], ["react-dom", "umd/react-dom.production.min.js"],
      ["lucide-react", "dist/umd/lucide-react.min.js"]]) {
      await page.addScriptTag({ content: fs.readFileSync(path.join(path.dirname(require.resolve(pkg + "/package.json")), script), "utf8") })
      if (pkg === "react") await page.evaluate(() => { window.react = window.React })
    }
    await page.addScriptTag({ content: [
      'window.modules = { react: React, "lucide-react": LucideReact, "@/lib/supabase/client": { getSupabase: async () => null } }',
      'modules["@/lib/target-intelligence/client-api"] = ' + browserModule("lib/target-intelligence/client-api.ts"),
      'modules["@/components/target-intelligence/InAppConfirmDialog"] = ' + browserModule(files[3]),
      "window.panels = [" + files.slice(0, 3).map(file => browserModule(file) + ".default").join(",") + "]",
    ].join(";\n") })
    await page.evaluate(({ base, candidate, workspaceId, other, nextId, staleId }) => {
      const root = ReactDOM.createRoot(document.getElementById("root"))
      if (!crypto.randomUUID) crypto.randomUUID = () => "synthetic"
      window.show = (panel, role = "owner") => root.render(React.createElement(window.panels[panel], {
        workspaceId, payload: { role, targets: [], summary: { target_count: 2 } },
      }))
      modules["@/lib/supabase/client"].getSupabase = async () => ({
        channel: () => ({ on: (_, __, reload) => {
          window.refreshRuns = reload
          return { subscribe() {}, unsubscribe() {} }
        } }),
      })
      let run = { ...base, id: nextId, own_run: true, status: "failed", progress_stage: "failed", last_error: "Synthetic fit failed" }
      window.showRun = row => { run = row; window.refreshRuns() }
      const a = { ...candidate, own_artifact: true, root_run_id: base.id, attempt_count: 1, status: "approved" }
      const c = { ...a, id: other, root_run_id: nextId, attempt_count: 2, workspace_target_id: null, architecture: "pooled_multitarget" }
      let artifacts = [a, { ...c, id: staleId, status: "ready_for_review", model_family: "extra_trees" }, c]
      window.posts = []
      window.fetch = async (url, opts = {}) => {
        if (opts.body) posts.push(JSON.parse(opts.body))
        if (url.endsWith("/datasets")) return Response.json({ datasets: [] })
        if (url.endsWith("/training-runs")) {
          if (window.delayRefresh) {
            window.delayRefresh = false
            return new Promise(resolve => { window.releaseA = () => resolve(Response.json({ runs: [base] })) })
          }
          return Response.json({ runs: [run] })
        }
        if (url.endsWith("/retry")) {
          run = { ...base, id: nextId, status: "queued", progress_stage: "queued", attempt_count: 2, artifact_ids: [], progress_percent: 0 }
          return Response.json({ run })
        }
        if (url.endsWith("/execute")) {
          run = { ...base, id: nextId, attempt_count: 2, artifact_ids: [other, staleId] }
          return Response.json({ run: { id: run.id, status: "queued" } })
        }
        if (url.endsWith("/artifacts") && opts.method === "PATCH") {
          artifacts = [a, c]
          return Response.json({ error: "Candidate no longer reviewable" }, { status: 404 })
        }
        if (url.endsWith("/artifacts")) return Response.json({ artifacts, can_deploy: true })
        if (url.includes("deployments?")) return Response.json({ deployments: [{ id: other, name: "Original A", status: "ready",
          task_type: "classification", model_family: "random_forest" }] })
        if (url.endsWith("/deployments")) {
          artifacts = artifacts.slice(1)
          return Response.json({ error: "Candidate unavailable" }, { status: 409 })
        }
        throw Error(url)
      }
      show(0)
    }, { base, candidate, workspaceId, other: uuid(77), nextId: uuid(78), staleId: uuid(79) })
    async function fits() {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "horizontal overflow")
    }
    await page.getByRole("alert").waitFor()
    assert.match(await page.getByRole("alert").innerText(), /Synthetic fit failed/)
    await page.getByText("0 candidates", { exact: true }).waitFor()
    await page.evaluate(() => { window.delayRefresh = true; refreshRuns() })
    await page.waitForFunction(() => typeof window.releaseA === "function")
    const retry = page.getByRole("button", { name: "Retry" })
    await page.keyboard.press("Tab")
    assert.equal(await retry.evaluate(el => el === document.activeElement && getComputedStyle(el).outlineStyle !== "none"), true)
    await fits()
    await page.keyboard.press("Enter")
    await page.getByText("2 candidates", { exact: true }).waitFor()
    await page.evaluate(async () => {
      releaseA()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    assert.equal(await page.getByText("2 candidates", { exact: true }).count(), 1)
    assert.equal(await page.getByText(new RegExp("Run " + uuid(78) + " · Attempt 2")).count(), 1)
    assert.deepEqual(await page.evaluate(() => posts), [{ attempt_count: 1 }, { attempt_count: 2 }])
    assert.equal(await page.getByRole("alert").count(), 0)
    const legacy = await legacyFixture().request("training-runs")
    await page.evaluate(row => window.showRun(row), legacy.data.runs[0])
    await page.getByText("0 candidates · Some results could not be verified", { exact: true }).waitFor()
    assert.equal(await page.getByText("2 candidates", { exact: true }).count(), 0)
    await fits()
    await page.evaluate(() => show(1, "viewer"))
    await page.getByRole("article").first().waitFor()
    assert.equal(await page.getByRole("link").count(), 0)
    assert.match(await page.getByRole("article").first().innerText(), new RegExp("Run " + runId + " · Attempt 1 · Target " + target))
    assert.match(await page.getByRole("article").last().innerText(), /Attempt 2 · Pooled targets/)
    const approve = page.getByRole("button", { name: "Approve for deployment" })
    assert.equal(await approve.count(), 0)
    await page.evaluate(() => show(1, "reviewer"))
    await approve.press("Enter")
    assert.match(await page.getByRole("dialog").innerText(), /Attempt 2 · Pooled targets/)
    await page.getByRole("button", { name: "Approve candidate" }).press("Enter")
    await page.getByText("Candidate no longer reviewable", { exact: true }).waitFor()
    assert.equal(await approve.count(), 0)
    assert.deepEqual(await page.evaluate(() => posts.at(-1)), { artifact_id: uuid(79), status: "approved" })
    await page.getByRole("article").first().waitFor()
    assert.equal(await page.getByRole("article").count(), 2)
    await fits()
    await page.evaluate(() => show(2))
    const select = page.getByRole("combobox", { name: /Approved candidate/ })
    await select.waitFor()
    const create = page.getByRole("button", { name: "Create deployment" })
    assert.equal(await create.isDisabled(), true)
    await select.selectOption(artifactId)
    await fits()
    await create.press("Enter")
    const dialog = page.getByRole("dialog")
    assert.match(await dialog.innerText(), new RegExp(runId))
    await fits()
    await dialog.getByRole("button", { name: "Create deployment" }).press("Enter")
    await page.getByRole("alert").waitFor()
    await page.getByText("Original A").waitFor()
    await select.waitFor()
    assert.equal(await select.inputValue(), "")
    assert.equal(await create.isDisabled(), true)
    assert.equal(await page.evaluate(() => posts.at(-1).artifact_id), artifactId)
    assert.deepEqual(errors, [])
  })
})
