import assert from "node:assert/strict"
import { test } from "node:test"
import { chromium, expect } from "@playwright/test"

// Use fresh local Flask and Next.js instances, as in anonymous-workflow.test.mjs.
const baseURL = new URL(process.env.MODELBENCH_TEST_URL || "http://127.0.0.1:50991")
assert.equal(baseURL.hostname, "127.0.0.1")
const rows = Array.from({ length: 10 }, (_, i) => ["O", "N", "Cl", "Br", "F", "=O"]
  .map((suffix, j) => "C".repeat(i + 2) + suffix + (j < 2 ? ",Active\n" : ",Inactive\n")).join(""))
const file = { name: "fixture.csv", mimeType: "text/csv",
  buffer: Buffer.from("smiles,bioactivity_class\n" + rows.join("")) }

test("ModelBench processes, trains and tunes with each selected policy", async t => {
  const browser = await chromium.launch({ channel: "chrome" })
  t.after(() => browser.close())
  for (const strategy of ["zero", "drop", "mean"]) {
    for (const sampling of [true, false]) {
      await t.test(`${strategy}, sampling ${sampling}`, async t => {
        const page = await browser.newPage({ baseURL: baseURL.href })
        t.after(() => page.close())
        const button = name => page.getByRole("button", { name })
        async function post(route, name, status) {
          const pending = page.waitForResponse(r => new URL(r.url()).pathname === "/api/training/" + route &&
            r.request().method() === "POST")
          await button(name).click()
          const response = await pending
          assert.equal(response.status(), status, await response.text())
          const body = response.request().postDataJSON()
          assert.equal(body.physchem.missing_strategy, strategy)
          assert.equal(body.use_resampling, sampling)
          return { body, result: await response.json() }
        }
        await page.goto("/ModelBench")
        await page.locator("#file-input").setInputFiles(file)
        await button("Upload Selected Files").click()
        await button("Proceed to Feature Engineering").click()
        await page.getByRole("checkbox", { name: /Molecular Fingerprints/ }).uncheck()
        await page.getByLabel("Missing Value Strategy").selectOption(strategy)
        await page.getByRole("checkbox", { name: /Handle Class Imbalance/ }).setChecked(sampling)
        const { result } = await post("process-data", /Process Data/, 200)
        assert.ok(result.data_id)
        assert.equal(result.summary.preprocessing.missing_strategy, strategy)
        assert.equal(result.summary.preprocessing.use_resampling, sampling)
        await expect(page.getByRole("status").filter({ hasText: "One-hot encoding skipped" }))
          .toContainText("protein_id column was absent")
        await button(/Proceed to Model Training/).click()
        await button(/Show .* more classifiers/).click()
        const model = "DecisionTreeClassifier"
        await page.getByRole("checkbox", { name: model, exact: true }).check()
        const training = await post("train", /Train Selected Models/, 202)
        assert.equal(training.body.data_id, result.data_id)
        await button(model).click()
        const summary = page.getByText(/Training retained 48 rows and dropped 0/)
        await expect(summary).toContainText(sampling ? "SMOTE-Tomek used 5" : "SMOTE-Tomek was off")
        const tuning = await post("tune-hyperparameters", /Start Hyperparameter Tuning/, 202)
        assert.equal(tuning.body.data_id, result.data_id)
        assert.deepEqual(tuning.body.model_names, [model])
        await expect(summary).toContainText("refitted on the training set", { timeout: 20000 })
        await expect(summary).toContainText(strategy === "drop" ? "Incomplete rows" : strategy + " imputation")
        await page.getByRole("tab", { name: /Features/ }).click()
        await page.getByRole("checkbox", { name: /Handle Class Imbalance/ }).setChecked(!sampling)
        await expect(page.getByRole("tab", { name: /Training/ })).toBeDisabled()
        await expect(button(/Proceed to Model Training/)).toHaveCount(0)
      })
    }
  }
})

test("fingerprint requests include only applicable size and path controls", async t => {
  const browser = await chromium.launch({ channel: "chrome" })
  t.after(() => browser.close())
  const page = await browser.newPage({ baseURL: baseURL.href })
  const button = name => page.getByRole("button", { name })
  await page.goto("/ModelBench")
  await page.locator("#file-input").setInputFiles(file)
  await button("Upload Selected Files").click()
  await button("Proceed to Feature Engineering").click()
  await page.getByLabel("nBits").fill("64")
  for (const [type, label, radius] of [["Morgan", "Radius", 2], ["Topological", null, null], ["RDKit", "Max Path", 4]]) {
    await page.getByLabel("Fingerprint Type").selectOption(type)
    if (label) await page.getByLabel(label, { exact: true }).fill(String(radius))
    else await expect(page.locator("#fp-radius")).toHaveCount(0)
    const pending = page.waitForResponse(r => new URL(r.url()).pathname === "/api/training/process-data")
    await button(/Process Data/).click()
    const response = await pending
    assert.equal(response.status(), 200, await response.text())
    assert.deepEqual(response.request().postDataJSON().fingerprints,
      { type, nbits: 64, ...(radius === null ? {} : { radius }) })
    assert.deepEqual((await response.json()).summary.preprocessing.fingerprints, { type, nbits: 64, radius })
    await expect(button(/Proceed to Model Training/)).toBeVisible()
  }
})
