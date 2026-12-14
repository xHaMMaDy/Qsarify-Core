import { randomUUID } from "node:crypto"
import { expect, test, type Locator, type Page } from "@playwright/test"

// Run against an isolated Next.js instance backed by local Flask, as for preprocessing.test.mjs.
const baseURL = process.env.MODELBENCH_TEST_URL
const model = "DecisionTreeClassifier"
const csv = Array.from({ length: 10 }, (_, i) =>
  ["O", "N", "Cl", "Br", "F", "=O"].map((suffix, j) =>
    ["C".repeat(i + 2) + suffix, (i + j) % 4 < 2 ? "Active" : "Inactive", "TGT_" + "ABC"[(j + 2 * i) % 3]].join(",")
  )
).flat().join("\n")

test.skip(!baseURL, "Set MODELBENCH_TEST_URL to a fresh loopback ModelBench instance")
test.use({ baseURL, channel: "chrome", viewport: { width: 1500, height: 950 } })
test.setTimeout(90_000)

type PaintedCanvas = HTMLCanvasElement & { painted?: { text: string; y: number }[] }
type Pair = [string, number]

async function prepare(page: Page) {
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1")
  const errors: string[] = []
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(baseURL!).origin
    ? route.continue() : route.abort())

  // Observe the actual tick and tooltip text without loading or registering any Chart.js modules.
  await page.addInitScript(() => {
    const clear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      const canvas = this.canvas as PaintedCanvas
      if (canvas.id.includes("fi-chart-")) canvas.painted = []
      clear.apply(this, args)
    }
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      const canvas = this.canvas as PaintedCanvas
      if (canvas.id.includes("fi-chart-")) {
        canvas.painted?.push({ text, y: this.getTransform().transformPoint({ x, y }).y / devicePixelRatio })
      }
      draw.call(this, text, x, y, maxWidth)
    }
  })

  await page.goto("/ModelBench")
  await page.locator("#file-input").setInputFiles({
    name: "importance.csv", mimeType: "text/csv", buffer: Buffer.from("smiles,bioactivity_class,protein_id\n" + csv),
  })
  const button = (name: string | RegExp) => page.getByRole("button", { name })
  await button("Upload Selected Files").click()
  await button("Proceed to Feature Engineering").click()
  await page.getByRole("checkbox", { name: /Molecular Fingerprints/ }).uncheck()
  await page.locator("#descriptors").selectOption(["MolWt", "MolLogP", "TPSA"])
  await button(/Process Data/).click()
  await button(/Proceed to Model Training/).click()
  await button(/Show .* more classifiers/).click()
  await page.getByRole("checkbox", { name: model, exact: true }).check()
  return { button, errors }
}

async function checkChart(canvas: Locator, expected: Pair[]) {
  if (!expected.length) {
    await expect(canvas).toHaveCount(0)
    return
  }
  await expect(canvas).toBeVisible()
  const painted = () => canvas.evaluate((el: PaintedCanvas) => el.painted ?? [])
  const text = async () => (await painted()).map(item => item.text)
  await expect.poll(text).toContain("Model feature importance")
  const ticks = await painted()
  let previousY = 0
  for (const [name, score] of expected) {
    const y = ticks.find(tick => tick.text === name)!.y
    expect(y, name).toBeGreaterThan(previousY)
    previousY = y
    // Hover at the tick's height, including rows whose bars have zero width.
    await canvas.hover({ position: { x: (await canvas.boundingBox())!.width - 30, y } })
    await expect.poll(async () => (await text()).slice(-2)).toEqual([name, `Model feature importance: ${score}`])
    expect((await text()).join(" ")).not.toMatch(/significance|SHAP|z-score|NaN|Infinity/i)
  }
}

test("trained and tuned tree charts pair each transformed feature with its fitted importance", async ({ page }) => {
  const { button, errors } = await prepare(page)
  for (const tuned of [false, true]) {
    const complete = page.waitForResponse(async response =>
      response.url().includes("/api/training/task-status/") && (await response.json()).status === "complete")
    await button(tuned ? /Start Hyperparameter Tuning/ : /Train Selected Models/).click()
    const { result } = await (await complete).json()
    const report = tuned ? result : result[model]
    const { features, importances } = report.plots.fi
    expect(features.slice().sort()).toEqual(["MolLogP", "MolWt", "TPSA", "protein_id_TGT_A", "protein_id_TGT_B", "protein_id_TGT_C"])
    expect(importances).toHaveLength(features.length)
    expect(importances.every(Number.isFinite)).toBe(true)
    expect(importances).toContain(0)
    const expected: Pair[] = features.map((name: string, i: number) => [name, importances[i]])
    if (!tuned) await button(model).click()
    await checkChart(page.locator(`#${tuned ? "tuned-" : ""}fi-chart-${model}`), expected.sort((a, b) => b[1] - a[1]))
    expect(errors).toEqual([])
  }
})

const legacy: Pair[] = [["Beta", 0.7], ["Alpha", 0.2], ["Gamma", 0.1]]
for (const { label, trained, tuned, expected } of [
  { label: "legacy tuple and map", trained: [["Alpha", "Beta", "Gamma"], [0.2, 0.7, 0.1]],
    tuned: { Gamma: 0.1, Beta: 0.7, Alpha: 0.2 }, expected: legacy },
  { label: "absent importance", trained: undefined, tuned: null, expected: [] },
  { label: "invalid pairs", trained: { features: ["A", "B"], importances: [1] },
    tuned: { features: ["A", "B"], importances: [1, null] }, expected: [] },
]) {
  test(label, async ({ page }) => {
    const { button, errors } = await prepare(page)
    for (const [endpoint, fi] of [["train", trained], ["tune-hyperparameters", tuned]] as const) {
      const baseline = endpoint === "train"
      const reservation = page.waitForResponse("**/api/training/cancel").then(response => response.json())
      await page.route("**/api/training/" + endpoint, async route => {
        const { status, ...task } = await reservation
        expect(status).toBe("reserved")
        const { kind, ...identity } = task
        expect(kind).toBe(baseline ? "training" : "tuning")
        expect(route.request().postDataJSON()).toMatchObject({ ...identity, model_names: [model] })
        const report = {
          status: "COMPLETED", metrics: { accuracy: 1 }, plots: { cm: [[6, 0], [0, 6]], fi },
          artifact_metadata: { ...task, model_name: model, artifact_kind: baseline ? "trained_model" : "tuned_model" },
        }
        await page.route("**/api/training/task-status/" + task.task_id, poll => poll.fulfill({
          json: { ...task, status: "complete", result: baseline ? { [model]: report } : report },
        }))
        await route.fulfill({ status: 202, json: { ...task, status: "pending" } })
      })
      await button(baseline ? /Train Selected Models/ : /Start Hyperparameter Tuning/).click()
      if (baseline) {
        await button(model).click()
        // Flask cannot reserve tuning for a base fit completed only in the browser.
        const { task_id, data_id } = await reservation
        await page.route("**/api/training/cancel", route => {
          const target = { data_id, base_task_id: task_id, model_name: model }
          expect(route.request().postDataJSON()).toMatchObject({ ...target, type: "tuning", expected_task_id: null })
          return route.fulfill({ json: { ...target, kind: "tuning", task_id: randomUUID(), status: "reserved" } })
        })
      }
      const prefix = baseline ? "" : "tuned-"
      await expect(page.locator(`#${prefix}cm-chart-${model}`)).toBeVisible()
      await checkChart(page.locator(`#${prefix}fi-chart-${model}`), expected)
      expect(errors).toEqual([])
    }
  })
}
