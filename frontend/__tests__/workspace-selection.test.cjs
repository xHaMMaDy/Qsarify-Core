// Run with node --test __tests__/workspace-selection.test.cjs from frontend.
// Render the actual panel and confirmation dialog with a local, in-memory API.
const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const ts = require("typescript")
const { chromium } = require("@playwright/test")

function browserModule(file) {
  const source = fs.readFileSync(path.resolve(__dirname, "..", file), "utf8")
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  })
  return `(function(exports, require) { ${outputText}\nreturn exports })({}, name => window.modules[name])`
}

const partition = {
  code: "test", schema_version: "workspace-scaffold-split-v1", method: "GroupShuffleSplit",
  grouping: "RDKit Bemis-Murcko", seed: 42, comparison_records: 4,
}
const selection = {
  role: "exploratory_model_selection", direction: "maximize", criterion: "mcc",
  independent_evaluation: false, partition,
}
const candidate = {
  id: "00000000-0000-0000-0000-000000000001", status: "ready_for_review", task_type: "classification",
  model_family: "logistic_regression", architecture: "separate_models", created_at: "2026-01-01T00:00:00Z",
  metrics: { accuracy: 0.75, balanced_accuracy: 0.5, precision: 0, recall: 0, f1: 0, roc_auc: 0.5,
    details: { available: false, counts: [0, 3] }, mcc: 0, pr_auc: null },
  model_card: { train_records: 16, test_records: 4, scaffold_count: 5, selection },
}

test("compare scores, retain warnings through explicit review and restrict downloads", async t => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  await page.setContent('<div id="root"></div>')
  for (const [pkg, filename] of [
    ["react", "umd/react.production.min.js"], ["react-dom", "umd/react-dom.production.min.js"],
    ["lucide-react", "dist/umd/lucide-react.min.js"],
  ]) {
    const location = path.join(path.dirname(require.resolve(pkg + "/package.json")), filename)
    await page.addScriptTag({ content: fs.readFileSync(location, "utf8") })
    if (pkg === "react") await page.evaluate(() => { window.react = window.React })
  }
  await page.addScriptTag({ content: `
    window.modules = { react: React, "lucide-react": LucideReact }
    modules["@/lib/target-intelligence/client-api"] = ${browserModule("lib/target-intelligence/client-api.ts")}
    modules["@/components/target-intelligence/InAppConfirmDialog"] = ${browserModule("components/target-intelligence/InAppConfirmDialog.tsx")}
    window.Panel = ${browserModule("components/target-intelligence/StudyCandidateReviewPanel.tsx")}.default
    window.root = ReactDOM.createRoot(document.getElementById("root"))
  ` })
  const regression = { ...candidate, task_type: "regression", status: "approved", model_family: "linear_regression",
    id: "regression", metrics: { mae: 0.000099, r2: -1.23456789 }, model_card: { selection: { ...selection,
      criterion: "r2", tie_break: "first_requested", tied_best_models: ["linear_regression", "support_vector_machine"] } } }
  const fixtures = [
    candidate, regression,
    { ...regression, id: "unavailable", status: "rejected", metrics: { r2: null },
      model_card: { selection: { ...selection, criterion: "r2", unavailable_reason: "Constant comparison responses." } } },
    { ...candidate, id: "legacy", status: "deployed", metrics: { mcc: 0 }, model_card: { test_records: 7 } },
    { ...candidate, id: "partial", status: "approved", model_card: { selection: { ...selection, partition: {} } } },
  ]
  await page.evaluate(artifacts => {
    window.calls = []
    window.fetch = async (url, options = {}) => {
      const body = options.body && JSON.parse(options.body)
      window.calls.push([url, options.method || "GET", body || null])
      return Response.json(body ? { artifact: { id: body.artifact_id, status: body.status } } : { artifacts })
    }
    window.show = role => window.root.render(window.React.createElement(window.Panel, {
      workspaceId: "study", payload: { role, summary: { target_count: 1 } },
    }))
    window.show("reviewer")
  }, fixtures)
  const cards = page.getByRole("article")
  const first = cards.first()
  await first.waitFor()
  assert.equal(await cards.count(), fixtures.length)
  assert.match(await first.innerText(), /Rank by highest MCC/)
  assert.match(await first.innerText(), /Comparison rows 4 · Scaffold split seed 42/)
  assert.equal(await first.locator("dt").first().innerText(), "MCC")
  assert.equal(await first.locator("dd").first().innerText(), "0")
  for (const expected of ["available", "No", "counts", "3", "Unavailable"]) {
    assert.equal(await first.getByText(expected, { exact: true }).count(), 1)
  }
  assert.match(await cards.nth(1).innerText(), /Rank by highest R²/)
  assert.match(await cards.nth(1).innerText(), /top scores tied/)
  assert.match(await cards.nth(1).innerText(), /-1\.23456789/)
  assert.match(await cards.nth(1).innerText(), /0\.000099/)
  assert.match(await cards.nth(2).innerText(), /Constant comparison responses/)
  assert.equal(await cards.nth(2).locator("dd").first().innerText(), "Unavailable")
  assert.equal(await page.getByText(/cannot independently estimate/).count(), 3)
  for (const i of [3, 4]) {
    const text = await cards.nth(i).innerText()
    assert.match(text, /Score provenance unavailable/)
    assert.doesNotMatch(text, /Exploratory|split seed|Rank by|Comparison rows/)
  }
  assert.match(await cards.nth(3).innerText(), /Other rows 7/)
  assert.doesNotMatch(await page.locator("body").innerText(), /Test rows|\[object Object\]/)
  assert.equal(await page.getByRole("link").count(), 0)
  const review = first.getByRole("button", { name: "Approve for deployment" })
  await review.press("Enter")
  await page.getByRole("dialog").waitFor()
  const endpoint = "/api/target-intelligence/workspaces/study/artifacts"
  assert.deepEqual(await page.evaluate(() => window.calls), [[endpoint, "GET", null]])
  await page.getByRole("button", { name: "Approve candidate" }).press("Enter")
  await first.getByText("approved", { exact: true }).waitFor()
  assert.match(await first.innerText(), /cannot independently estimate/)
  for (const role of ["owner", "admin", "viewer", "editor"]) {
    await page.evaluate(value => window.show(value), role)
    const allowed = ["owner", "admin"].includes(role)
    await first.getByRole("link").first().waitFor({ state: allowed ? "visible" : "detached" })
    assert.deepEqual(await first.getByRole("link").evaluateAll(links => links.map(a => a.getAttribute("href"))),
      allowed ? ["model", "manifest", "bundle"].map(kind => `${endpoint}/${candidate.id}/download?kind=${kind}`) : [])
  }
  assert.deepEqual(await page.evaluate(() => window.calls), [
    [endpoint, "GET", null], [endpoint, "PATCH", { artifact_id: candidate.id, status: "approved" }],
  ])
  assert.deepEqual(errors, [])
})
