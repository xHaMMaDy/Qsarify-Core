import { expect, test, type Page } from "@playwright/test"

// Use a disposable loopback pair as in anonymous-workflow.test.mjs. Upload,
// preprocessing and catalog are real. Delay individual responses after delivery
// to exercise generation checks even when abort cannot stop an application callback.
const baseURL = process.env.MODELBENCH_TEST_URL
test.skip(!baseURL, "Set MODELBENCH_TEST_URL to a fresh loopback Next.js instance")
test.use({ baseURL, channel: "chrome", contextOptions: { reducedMotion: "reduce", serviceWorkers: "block" } })
test.setTimeout(90000)

const tree = "DecisionTreeClassifier"
const logistic = "LogisticRegression"
const csv = Buffer.from("smiles,bioactivity_class\n" + Array.from({ length: 20 }, (_, i) =>
  "C".repeat(i + 2) + "O,Active\n" + "C".repeat(i + 2) + "N,Inactive\n").join(""))

type Task = { task_id: string; data_id: string; kind: string; model_name?: string; base_task_id?: string }
type Gate = Window & {
  hold?: string
  held?: boolean
  release?: () => void
  resumed?: boolean
  expire?: () => void
}

async function setup(page: Page, models = [tree]) {
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1")
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true)
  const errors: string[] = []
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", route => new URL(route.request().url()).origin === new URL(baseURL!).origin
    ? route.continue() : route.abort())
  await page.addInitScript(() => {
    const w = window as Gate
    const timeout = AbortSignal.timeout.bind(AbortSignal)
    AbortSignal.timeout = ms => {
      if (ms !== 900000) return timeout(ms)
      const controller = new AbortController()
      w.expire = () => controller.abort(new DOMException("fixture deadline", "TimeoutError"))
      return controller.signal
    }
    const send = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const response = await send(input, init)
      if (w.hold && response.url.includes(w.hold)) {
        w.hold = ""
        const method = response.url.includes("download-") ? "blob" : "json"
        const read = response[method].bind(response)
        response[method] = async () => {
          const result = await read()
          await new Promise<void>(resolve => { w.held = true; w.release = resolve })
          w.resumed = true
          return result
        }
      }
      return response
    }
  })
  const hold = (path: string) => page.evaluate(value => {
    Object.assign(window, { hold: value, held: false, resumed: false })
  }, path)
  const held = () => page.waitForFunction(() => (window as Gate).held)
  const release = async () => {
    await page.evaluate(() => (window as Gate).release!())
    await page.waitForFunction(() => (window as Gate).resumed)
  }
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" })
  const tab = (name: RegExp) => page.getByRole("tab", { name })
  const alert = page.getByRole("alert")
  await page.goto("/ModelBench")
  await page.locator("#file-input").setInputFiles({ name: "fixture.csv", mimeType: "text/csv", buffer: csv })
  await button("Upload Selected Files").click()
  await button("Proceed to Feature Engineering").click()
  await button(/Process Data/).click()
  await button(/Proceed to Model Training/).click()
  await button(/Show .* more classifiers/).click()
  for (const name of models) await page.getByRole("checkbox", { name, exact: true }).check()

  const slots = new Map<string, string>()
  const tasks = new Map<string, Task>()
  const downloads: string[] = []
  const submits: string[] = []
  const reservations: Array<string | null> = []
  const options = { mode: "complete" }
  await page.route("**/api/training/cancel", async route => {
    const { type, data_id, expected_task_id, model_name, base_task_id } = route.request().postDataJSON()
    const slot = model_name || ""
    reservations.push(expected_task_id)
    if (options.mode === "conflict") slots.set(slot, "external")
    if (expected_task_id !== (slots.get(slot) ?? null)) {
      await route.fulfill({ status: 409, json: { error: "Conflict", current_task_id: slots.get(slot) ?? null } })
      return
    }
    if (slot) expect(base_task_id).toBe(slots.get(""))
    else slots.clear()
    const task_id = "fit-" + (tasks.size + 1)
    const task = { task_id, data_id, kind: type, model_name, base_task_id }
    slots.set(slot, task_id)
    tasks.set(task_id, task)
    await route.fulfill({ json: { ...task, status: "reserved" } })
  })
  await page.route(/\/api\/training\/(train|tune-hyperparameters)$/, async route => {
    const body = route.request().postDataJSON()
    const task = tasks.get(body.task_id)!
    submits.push(body.task_id)
    expect(body.data_id).toBe(task.data_id)
    expect(body.base_task_id).toBe(task.base_task_id)
    expect(body.model_name).toBe(task.model_name)
    if (options.mode === "lost") return route.abort()
    if (options.mode === "reject") return route.fulfill({ status: 400, json: { error: "Invalid parameter" } })
    await route.fulfill({ status: 202, json: { ...task, status: "pending" } })
  })
  await page.route("**/api/training/task-status/*", async route => {
    const task = tasks.get(route.request().url().split("/").pop()!)!
    const mode = options.mode
    if (mode === "expired") return route.fulfill({ status: 404, json: { error: "Fit expired" } })
    if (mode === "running") return route.fulfill({ json: { ...task, status: "running", progress: "Still fitting" } })
    if (mode === "failed") return route.fulfill({ json: {
      ...task, status: "error", error: "Fit failed on synthetic input",
      failed_candidates: task.model_name ? [{ index: 2, reason: "INSUFFICIENT_NEIGHBORS" }] : {},
    } })
    const candidate = (model_name: string) => ({
      status: "COMPLETED_WITH_UNAVAILABLE_METRICS",
      artifact_metadata: { ...task, model_name, artifact_kind: task.model_name ? "tuned_model" : "trained_model" },
      metrics: { accuracy: 0, mcc: model_name === tree ? null : -1, Active: { support: 0 }, Inactive: 42,
        "weighted avg": { "f1-score": 0 } },
      metric_reasons: model_name === tree ? { mcc: "CONSTANT_PREDICTIONS" } : {},
      plots: { cm: [[0, 2], [2, 0]], roc: { auc: 0, fpr: [0, 1, 1], tpr: [0, 0, 1] },
        fi: { features: ["MolWt"], importances: [1] } },
    })
    const result = task.model_name ? candidate(task.model_name) :
      Object.fromEntries(models.filter(name => name !== "GaussianNB").map(name => [name, candidate(name)]))
    await route.fulfill({ json: {
      ...task, status: "complete", result, data_id: mode === "wrong" ? "stale" : task.data_id,
      failed_candidates: !task.model_name && models.includes("GaussianNB")
        ? { GaussianNB: { error: "GaussianNB failed to converge" } } : {},
    } })
  })
  await page.route("**/api/download-*/**", async route => {
    const url = new URL(route.request().url())
    downloads.push(url.pathname + url.search)
    if (options.mode === "unavailable") return route.fulfill({ status: 404, json: { error: "Unavailable" } })
    await route.fulfill({ body: "synthetic", headers: { "Content-Disposition": "attachment" } })
  })
  const empty = async () => {
    await expect(tab(/Evaluation/)).toBeDisabled()
    await expect(tab(/Tuned Results/)).toHaveCount(0)
    await expect(page.locator("main canvas")).toHaveCount(0)
    await expect(button(/^Download/)).toHaveCount(0)
  }
  return { errors, options, hold, held, release, reservations, submits, downloads, button, tab, alert, empty,
    train: button(/Train Selected Models/), tune: button("Start Hyperparameter Tuning") }
}

for (const width of [360, 768, 1440]) {
  test(`partial A, failed B and keyboard retry C at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 920 })
    const f = await setup(page, [tree, logistic, "GaussianNB"])
    await f.train.click()
    await expect(f.alert.filter({ hasText: "GaussianNB failed to converge" })).toBeVisible()
    await expect(f.button("GaussianNB")).toHaveCount(0)
    await expect(page.getByText("0.0%", { exact: true })).toBeVisible()
    await expect(page.getByText("AUC: 0.000", { exact: true })).toBeVisible()
    await expect(page.getByText(/MCC unavailable because/)).toBeVisible()
    const rows = page.getByRole("row")
    await expect(rows.filter({ hasText: tree }).locator("td").last()).toHaveText("N/A")
    const winner = rows.filter({ hasText: logistic }).locator("td").last()
    await expect(winner).toHaveText("-1.000")
    await expect(winner).toHaveClass(/text-emerald-400/)
    await expect(page.locator("#overlay-roc-chart")).toBeVisible()
    await expect(page.locator("#cm-chart-" + tree)).toBeVisible()
    await expect(page.locator("#fi-chart-" + tree)).toBeVisible()
    await expect(page.locator("#roc-chart-" + tree)).toBeVisible()
    await expect(page.getByText("Training run fit-1")).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await f.tune.click()
    await expect(page.getByText("Tuning run fit-2")).toBeVisible()
    await expect(rows.filter({ hasText: "Active" }).locator("td").last()).toHaveText("0")
    await expect(rows.filter({ hasText: "Inactive" })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    f.options.mode = "failed"
    await page.keyboard.press("Control+Enter")
    const retry = f.button("Retry training")
    await expect(f.alert.filter({ hasText: "Fit failed on synthetic input" })).toBeVisible()
    await f.empty()
    await expect(retry).toBeFocused()
    await page.keyboard.press("Shift+Tab")
    await page.keyboard.press("Tab")
    await expect(retry).toBeFocused()
    await expect(retry).toHaveCSS("outline-style", "solid")
    f.options.mode = "complete"
    await page.keyboard.press("Enter")
    await expect(page.getByText("Training run fit-4")).toBeVisible()
    await expect(page.getByText(/Fit failed on synthetic input/)).toHaveCount(0)
    expect(f.reservations).toEqual([null, null, "fit-1", "fit-3"])
    await page.reload()
    await f.empty()
    await expect(f.tab(/Training/)).toBeDisabled()
    expect(f.errors).toEqual([])
  })
}

test("serialize cancellation during reserve, then ignore late POST, poll, error and reset callbacks", async ({ page }) => {
  const f = await setup(page)
  for (const path of ["/cancel", "/train", "/task-status/", "/task-status/"]) {
    f.options.mode = f.reservations.length === 6 ? "failed" : "complete"
    await f.hold(path === "/train" ? "/training/train" : path)
    await f.train.click()
    await f.held()
    await f.button("Cancel training").click()
    if (path === "/cancel") {
      expect(f.reservations).toEqual([null])
      await f.release()
    }
    await expect(f.alert.filter({ hasText: "Cancelled" })).toBeVisible()
    if (path !== "/cancel") await f.release()
    await f.empty()
  }
  expect(f.submits).toEqual(["fit-3", "fit-5", "fit-7"])
  expect(f.reservations).toEqual([null, ...Array.from({ length: 7 }, (_, i) => "fit-" + (i + 1))])
  f.options.mode = "complete"
  await f.hold("/task-status/")
  await f.train.click()
  await f.held()
  await f.button("Reset").click()
  await f.release()
  await f.empty()
  await expect(f.tab(/Training/)).toBeDisabled()
  expect(f.errors).toEqual([])
})

test("conflict needs explicit retry, failed and uncertain submissions never publish, deadline rotates the slot", async ({ page }) => {
  const f = await setup(page)
  const retry = f.button("Retry training")
  f.options.mode = "conflict"
  await f.train.click()
  await expect(f.alert.filter({ hasText: "current attempt changed" })).toBeVisible()
  expect(f.submits).toEqual([])
  for (const [mode, message] of [
    ["reject", "Invalid parameter"], ["lost", "Could not confirm"], ["wrong", "different attempt"],
    ["expired", "Fit expired"], ["running", "timed out"],
  ]) {
    f.options.mode = mode
    await retry.click()
    if (mode === "running") {
      await expect(page.getByText("Still fitting")).toBeVisible()
      await page.evaluate(() => (window as Gate).expire!())
    }
    await expect(f.alert.filter({ hasText: message })).toBeVisible()
    await expect(retry).toBeEnabled()
    await f.empty()
  }
  expect(f.reservations).toEqual([null, "external", "fit-1", "fit-2", "fit-3", "fit-4", "fit-5", "fit-6", "fit-7"])
  f.options.mode = "complete"
  await retry.press("Enter")
  await expect(page.getByText("Training run fit-9")).toBeVisible()
  await f.tab(/Training/).click()
  await f.button("None").click()
  await page.keyboard.press("Control+Enter")
  await expect(f.alert.filter({ hasText: "Select at least one model" })).toBeVisible()
  await f.empty()
  expect(f.reservations.at(-1)).toBe("fit-9")
  expect(f.submits.at(-1)).toBe("fit-9")
  expect(f.errors).toEqual([])
})

test("all four download names follow successful IDs and a delayed blob cannot click after retraining", async ({ page }) => {
  const f = await setup(page)
  const saved: string[] = []
  page.on("download", item => saved.push(item.suggestedFilename()))
  await f.train.click()
  for (const tuned of [false, true]) {
    if (tuned) await f.tune.click()
    const id = tuned ? "fit-2" : "fit-1"
    for (const report of [false, true]) {
      const kind = report ? (tuned ? "tuning-report" : "report") : (tuned ? "tuned-model" : "model")
      const ready = page.waitForEvent("download")
      await f.button(report ? "Download HTML Report" : tuned ? "Download Tuned Model" : "Download Model").click()
      expect((await ready).suggestedFilename()).toContain(id)
      expect(f.downloads.at(-1)).toBe(`/api/download-${kind}/${tree}?task_id=${id}`)
    }
  }
  await f.hold("/download-tuned-model/")
  await f.button("Download Tuned Model").click()
  await f.held()
  await page.keyboard.press("Control+Enter")
  await expect(page.getByText("Training run fit-3")).toBeVisible()
  await f.release()
  await expect(f.tab(/Tuned Results/)).toHaveCount(0)
  f.options.mode = "unavailable"
  await f.button("Download Model").click()
  await expect(f.alert.filter({ hasText: "no longer available" })).toBeVisible()
  await f.empty()
  expect(saved).toHaveLength(4)
  expect(f.downloads).toHaveLength(6)
  expect(f.downloads.join(" ")).not.toContain("history")
  expect(f.errors).toEqual([])
})

test("parallel tuning keeps independent models, failed retuning removes only its previous result", async ({ page }) => {
  const f = await setup(page, [tree, logistic])
  await f.train.click()
  await expect(f.tune).toBeVisible()
  await f.hold("/task-status/")
  await f.tune.click()
  await f.held()
  await f.button(logistic).click()
  await f.tune.click()
  await expect(page.getByText("Tuning run fit-3")).toBeVisible()
  await f.release()
  await expect(page.getByText("Tuning run fit-2")).toBeVisible()
  await expect(page.locator("#tuned-overlay-roc-chart")).toBeVisible()
  await f.tab(/Evaluation/).click()
  await f.button(tree).click()
  f.options.mode = "failed"
  await f.tune.click()
  await expect(f.alert.filter({ hasText: "grid index 2" })).toBeVisible()
  await f.tab(/Tuned Results/).click()
  await expect(f.button(tree)).toHaveCount(0)
  await expect(page.getByText("Tuning run fit-3")).toBeVisible()
  await expect(page.locator("#tuned-overlay-roc-chart")).toHaveCount(0)
  f.options.mode = "complete"
  await f.button("Retry tuning for " + tree).press("Enter")
  await expect(page.getByText("Tuning run fit-5")).toBeVisible()
  expect(f.reservations).toEqual([null, null, null, "fit-2", "fit-4"])
  await f.tab(/Evaluation/).click()
  await f.hold("/task-status/")
  await f.tune.click()
  await f.held()
  await f.button("Cancel tuning for " + tree).click()
  await expect(f.alert.filter({ hasText: "Cancelled" })).toBeVisible()
  await f.release()
  await f.tab(/Tuned Results/).click()
  await expect(f.button(tree)).toHaveCount(0)
  await expect(page.getByText("Tuning run fit-3")).toBeVisible()
  await f.tab(/Features/).click()
  await f.button(/Process Data/).click()
  await f.empty()
  expect(f.errors).toEqual([])
})

test("late A cannot paint over C after cancelled A and failed B", async ({ page }) => {
  const f = await setup(page)
  await f.hold("/task-status/")
  await f.train.click()
  await f.held()
  await f.button("Cancel training").click()
  await expect(f.alert.filter({ hasText: "Cancelled" })).toBeVisible()
  f.options.mode = "failed"
  await f.train.click()
  await expect(f.alert.filter({ hasText: "Fit failed on synthetic input" })).toBeVisible()
  await f.empty()
  f.options.mode = "complete"
  await f.button("Retry training").press("Enter")
  await expect(page.getByText("Training run fit-4")).toBeVisible()
  const canvas = page.locator("#cm-chart-" + tree)
  await expect(canvas).toBeVisible()
  const pixels = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL())
  const before = await pixels()
  await f.release()
  await expect(page.getByText("Training run fit-4")).toBeVisible()
  expect(await pixels()).toBe(before)
  expect(f.errors).toEqual([])
})
