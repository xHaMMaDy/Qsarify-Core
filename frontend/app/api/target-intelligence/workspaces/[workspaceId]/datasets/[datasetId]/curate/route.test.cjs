const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")
const vm = require("node:vm")
const ts = require("typescript")
const { NextResponse } = require("next/server")

const fixtureId = "00000000-0000-0000-0000-000000000001"

function loadRoute(filename, dependencies) {
  const source = fs.readFileSync(filename, "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  vm.runInNewContext(outputText, {
    exports,
    require: (name) => {
      assert.ok(Object.hasOwn(dependencies, name), name)
      return dependencies[name]
    },
    fetch: dependencies.fetch,
  }, { filename })
  return exports.POST
}

const scenarios = [
  {
    name: "Study curation forwards the saved cutoff and preparation uses the persisted labels",
    records: [
      { smiles: "CCO", standard_value: 500, standard_relation: ">" },
      { smiles: "CCN", standard_value: 750, standard_relation: "=" },
    ],
    config: { threshold_nm: 500 },
    taskType: "classification",
    labels: { 0: 2 },
    checkCuration(saved) {
      assert.equal(saved.curation_summary.activity_threshold_nm, 500)
      assert.deepEqual(saved.curated_records.map(row => row.bioactivity_class), ["Inactive", "Inactive"])
    },
  },
  {
    name: "Study curation groups partly annotated records under the owning target",
    records: [
      { smiles: "CCO", uniprot_id: "P12345", standard_value: 25, standard_relation: "=" },
      { smiles: "C(C)O", bioactivity_class: "Inactive" },
      { smiles: "CCN", activity_id: 99, bioactivity_class: "Active" },
    ],
    config: {},
    taskType: "classification",
    labels: { 1: 1 },
    checkCuration(saved) {
      assert.equal(saved.curation_summary.conflicting_duplicate_groups, 1)
      assert.equal(saved.curation_summary.conflicting_duplicate_rows, 2)
      assert.deepEqual(saved.curated_records.map(row => [row.smiles, row.bioactivity_class, row.activity_id]), [["CCN", "Active", 99]])
    },
  },
  {
    name: "Study curation preserves standalone pIC50 values for regression preparation",
    records: [
      { smiles: "CCO", standard_value: 100, standard_relation: "=" },
      { smiles: "CCN", pIC50: 6.0 },
    ],
    config: {},
    taskType: "regression",
    labels: { "6.0": 1, "7.0": 1 },
    checkCuration(saved) {
      assert.deepEqual(saved.curated_records.map(row => [row.smiles, row.pIC50]), [["CCO", 7], ["CCN", 6]])
    },
  },
]

for (const scenario of scenarios) test(scenario.name, async () => {
  const flaskOrigin = process.env.QSARIFY_TEST_FLASK_ORIGIN
  assert.match(flaskOrigin ?? "", /^http:\/\/127\.0\.0\.1:\d+$/)
  const saved = {
    records: scenario.records, collection_config: scenario.config, workspace_target_id: fixtureId, status: "saved",
  }
  const supabase = {
    from(table) {
      assert.equal(table, "ti_training_datasets")
      return {
        select(columns) {
          const selected = new Set(columns.split(", "))
          return {
            eq() { return this },
            async maybeSingle() {
              return { data: Object.fromEntries(Object.entries(saved).filter(([key]) => selected.has(key))) }
            },
          }
        },
        update(values) {
          Object.assign(saved, values)
          return {
            eq() { return this },
            select() { return this },
            async single() { return { data: { ...saved } } },
          }
        },
      }
    },
  }
  const dependencies = {
    "next/server": { NextResponse },
    "@/lib/flask-proxy": {
      getFlaskUrl: pathname => pathname,
      getFlaskHeaders: async (_request, contentType) => ({ "Content-Type": contentType }),
    },
    "@/lib/target-intelligence/workspace-server": {
      getWorkspaceAccess: async () => ({ access: { supabase } }),
    },
    fetch(pathname, init) {
      return fetch(new URL(pathname, flaskOrigin), init)
    },
  }
  const context = { params: Promise.resolve({ workspaceId: fixtureId, datasetId: fixtureId }) }
  const request = () => new Request("http://localhost/study", {
    method: "POST", body: JSON.stringify({ task_type: scenario.taskType }),
  })
  const curate = loadRoute(path.join(__dirname, "route.ts"), dependencies)
  const prepare = loadRoute(path.join(__dirname, "../prepare/route.ts"), dependencies)

  const curated = await curate(request(), context)
  assert.equal(curated.status, 200)
  assert.ok(saved.curated_records.every(row => row.workspace_target_id === fixtureId))
  scenario.checkCuration(saved)

  const prepared = await prepare(request(), context)
  assert.equal(prepared.status, 200)
  const { dataset } = await prepared.json()
  assert.equal(dataset.status, "ready_for_training")
  assert.deepEqual(dataset.curation_summary, saved.curation_summary)
  assert.deepEqual(dataset.preparation_summary.label_counts, scenario.labels)
})
