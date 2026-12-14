import assert from "node:assert/strict"
import { test } from "node:test"
import { formatMetric, highestMetric, metricNotes, tuningFailureDetails } from "./metrics.ts"

test("failed tuning explains fit and preflight failures by original grid index", () => {
  assert.equal(tuningFailureDetails(), "")
  const text = tuningFailureDetails([
    { index: 0, reason: "CV_FIT_FAILED" },
    { index: 1, reason: "INSUFFICIENT_NEIGHBORS" },
    { index: 2, reason: "CV_FIT_FAILED" },
  ])
  assert.match(text, /grid index 0.*fitting failed.*grid index 1.*too few training rows.*grid index 2.*fitting failed/)
})

test("ModelBench formats real zero and negative scores without inventing missing values", () => {
  for (const missing of [null, undefined, NaN, Infinity, -Infinity, "0"]) {
    assert.equal(formatMetric(missing), "N/A")
    assert.equal(formatMetric(missing, true), "N/A")
  }
  assert.equal(formatMetric(0), "0.000")
  assert.equal(formatMetric(0, true), "0.0%")
  assert.equal(formatMetric(-0.75), "-0.750")
})

test("ranking uses only finite scores, including negative MCC and zero", () => {
  assert.equal(highestMetric([undefined, null, NaN, Infinity, -Infinity]), null)
  assert.equal(highestMetric([null, -0.9, -0.5, undefined]), -0.5)
  assert.equal(highestMetric([null, -0.5, 0]), 0)
})

test("valid label-only results explain unavailable metrics and partial search failure", () => {
  const result = JSON.parse(JSON.stringify({
    status: "COMPLETED_WITH_UNAVAILABLE_METRICS",
    panel_status: "SINGLETON_MINORITY",
    metrics: { f1: 0, mcc: null, roc_auc: null, pr_auc: null },
    metric_reasons: {
      mcc: "CONSTANT_PREDICTIONS", "Active.precision": "NO_PREDICTED_ACTIVE",
      "weighted avg.precision": "NO_PREDICTED_ACTIVE", roc_auc: "MISSING_PROBABILITIES",
      pr_auc: "MISSING_PROBABILITIES",
    },
    failed_candidates: [{ status: "CANDIDATE_FAILED", cv_score: null }],
  }))
  assert.equal(formatMetric(result.metrics.f1), "0.000")
  assert.equal(formatMetric(result.metrics.mcc), "N/A")
  const notes = metricNotes(result)
  assert.match(notes, /MCC unavailable because the model predicted only one class/)
  assert.match(notes, /no Active rows/)
  assert.match(notes, /ROC AUC, Average precision unavailable because the model supplied no probabilities/)
  assert.match(notes, /Only one test row/)
  assert.match(notes, /Excluded 1 failed/)
  assert.equal(metricNotes({ metric_reasons: {} }), "")
})

test("the report distinguishes a missing MCC from a negative winner", {
  skip: !process.env.MODELBENCH_TEST_URL,
}, async t => {
  const baseURL = new URL(process.env.MODELBENCH_TEST_URL)
  assert.equal(baseURL.hostname, "127.0.0.1")
  const { chromium, expect } = await import("@playwright/test")
  const browser = await chromium.launch({ channel: "chrome" })
  t.after(() => browser.close())
  const page = await browser.newPage({ baseURL: baseURL.href })
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  const button = name => page.getByRole("button", { name })
  const csv = Array.from({ length: 10 }, (_, i) => "C".repeat(i + 2))
    .map(chain => chain + "O,Active\n" + chain + "N,Inactive\n").join("")
  await page.goto("/ModelBench")
  await page.locator("#file-input").setInputFiles({ name: "fixture.csv", mimeType: "text/csv",
    buffer: Buffer.from("smiles,bioactivity_class\n" + csv) })
  await button("Upload Selected Files").click()
  await button("Proceed to Feature Engineering").click()
  await button(/Process Data/).click()
  await button(/Proceed to Model Training/).click()
  await button(/Show .* more classifiers/).click()
  const models = ["DecisionTreeClassifier", "LogisticRegression", "GaussianNB"]
  for (const name of models) await page.getByRole("checkbox", { name, exact: true }).check()

  // Keep upload, processing and reservation real. Supply a deterministic partial fit.
  const reservation = page.waitForResponse("**/api/training/cancel").then(response => response.json())
  await page.route("**/api/training/train", async route => {
    const { status, ...task } = await reservation
    assert.equal(status, "reserved")
    const body = route.request().postDataJSON()
    assert.equal(body.task_id, task.task_id)
    assert.equal(body.data_id, task.data_id)
    assert.deepEqual(body.model_names.toSorted(), models.toSorted())
    const artifact = model_name => ({ ...task, model_name, artifact_kind: "trained_model" })
    await page.route("**/api/training/task-status/" + task.task_id, poll => poll.fulfill({ json: {
      ...task, status: "complete",
      failed_candidates: { GaussianNB: { status: "CANDIDATE_FAILED", error: "GaussianNB failed to fit" } },
      result: {
        DecisionTreeClassifier: {
          status: "COMPLETED_WITH_UNAVAILABLE_METRICS", metrics: { accuracy: 0.5, mcc: null },
          artifact_metadata: artifact("DecisionTreeClassifier"),
          metric_reasons: { mcc: "CONSTANT_PREDICTIONS", roc_auc: "MISSING_PROBABILITIES" },
          plots: { cm: [[2, 0], [2, 0]], roc: null },
        },
        LogisticRegression: {
          status: "COMPLETED", artifact_metadata: artifact("LogisticRegression"),
          metrics: { accuracy: 0, mcc: -1 }, plots: { cm: [[0, 2], [2, 0]] },
        },
      },
    } }))
    await route.fulfill({ status: 202, json: { ...task, status: "pending" } })
  })
  await button(/Train Selected Models/).click()
  await button("DecisionTreeClassifier").click()
  await expect(page.getByText(/MCC unavailable because/)).toBeVisible()
  await expect(page.getByRole("alert").filter({ hasText: "GaussianNB failed to fit" })).toBeVisible()
  await expect(button("GaussianNB")).toHaveCount(0)
  await expect(button("Download Model")).toBeVisible()
  await expect(page.locator("#cm-chart-DecisionTreeClassifier")).toBeVisible()
  const rows = page.getByRole("row")
  await expect(rows.filter({ hasText: "DecisionTreeClassifier" }).locator("td").last()).toHaveText("N/A")
  const winner = rows.filter({ hasText: "LogisticRegression" }).locator("td").last()
  await expect(winner).toHaveText("-1.000")
  await expect(winner).toHaveClass(/text-emerald-400/)
  await button("LogisticRegression").click()
  await expect(page.getByText("0.0%", { exact: true })).toBeVisible()
  assert.deepEqual(errors, [])
})
