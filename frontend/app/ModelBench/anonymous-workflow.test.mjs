import assert from "node:assert/strict"
import { test } from "node:test"
import { chromium, expect, request } from "@playwright/test"

// Run against a fresh local Next.js instance backed by a fresh local Flask instance.
const baseURL = new URL(process.env.MODELBENCH_TEST_URL || "http://127.0.0.1:50991")
assert.equal(baseURL.hostname, "127.0.0.1")

const csv = {
  name: "example.csv",
  mimeType: "text/csv",
  buffer: Buffer.from("smiles,bioactivity_class\n" + Array.from({ length: 5 }, (_, i) => {
    const chain = "C".repeat(i + 2)
    return ["O", "=O", "Cl", "F", "N", "#N", "Br", "I"]
      .map((suffix, j) => chain + suffix + (j < 4 ? ",Active\n" : ",Inactive\n")).join("")
  }).join("")),
}
const features = { use_fingerprints: { type: "Morgan", radius: 2, nbits: 8 } }
const trainingPath = "/api/training/train"
const processPath = "/api/training/process-data"
const resetPath = "/api/training/reset"

test("editing Logistic Regression C sends a numeric training parameter accepted by Flask", async (t) => {
  const browser = await chromium.launch({ channel: "chrome" })
  t.after(() => browser.close())
  const page = await browser.newPage({ baseURL: baseURL.href })

  await page.goto("/ModelBench")
  await page.locator("#file-input").setInputFiles(csv)
  await page.getByRole("button", { name: "Upload Selected Files" }).click()
  await page.getByRole("button", { name: "Proceed to Feature Engineering" }).click()
  await page.getByRole("button", { name: /Process Data/ }).click()
  await page.getByRole("button", { name: /Proceed to Model Training/ }).click()
  await page.getByRole("button", { name: /Show .* more classifiers/ }).click()
  await page.getByRole("checkbox", { name: "LogisticRegression", exact: true }).check()

  const c = page.getByRole("slider", { name: "C", exact: true })
  await expect(c).toHaveAttribute("min", "-4")
  await expect(c).toHaveAttribute("max", "4")
  await expect(c).toHaveAttribute("step", "0.1")
  await c.press("ArrowRight")
  await expect(c).toHaveValue("0.1")

  const responsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === trainingPath && response.request().method() === "POST"
  )
  await page.getByRole("button", { name: /Train Selected Models/ }).click()
  const response = await responsePromise
  assert.equal(response.request().postDataJSON().hyperparameters.LogisticRegression.C, 0.1)
  assert.equal(response.status(), 202, await response.text())
})

test("Next.js Reset clears the current Flask session and propagates its quota", async (t) => {
  const client = await request.newContext({
    baseURL: baseURL.href,
    extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.28" },
  })
  t.after(() => client.dispose())

  const upload = await client.post("/api/training/upload", { multipart: { files: csv } })
  assert.equal(upload.status(), 200, await upload.text())
  assert.ok((await client.storageState()).cookies.length)
  const prepared = await client.post(processPath, { data: features })
  assert.equal(prepared.status(), 200, await prepared.text())

  const reset = await client.post(resetPath)
  assert.equal(reset.status(), 200, await reset.text())
  const resetBody = await reset.json()
  assert.match(resetBody.message, /Session state cleared/)
  assert.equal(resetBody.models_deleted, false)
  assert.ok(reset.headers()["set-cookie"])

  const afterReset = await client.post(processPath, { data: features })
  assert.equal(afterReset.status(), 400, await afterReset.text())
  assert.match((await afterReset.json()).error, /Upload files first/)

  for (let i = 1; i < 100; i++) {
    const response = await client.post(resetPath)
    assert.equal(response.status(), 200, await response.text())
  }
  const limited = await client.post(resetPath)
  assert.equal(limited.status(), 429)
  assert.equal((await limited.json()).code, "rate_limit_exceeded")
  assert.ok(Number(limited.headers()["retry-after"]) > 0)
})

test("Next.js still limits local-only training routes", async (t) => {
  const client = await request.newContext({
    baseURL: baseURL.href,
    extraHTTPHeaders: { "X-Forwarded-For": "192.0.2.29" },
  })
  t.after(() => client.dispose())

  const statusPath = "/api/training/status"
  for (let i = 0; i < 100; i++) {
    const response = await client.get(statusPath)
    assert.equal(response.status(), 410, await response.text())
  }
  const limited = await client.get(statusPath)
  assert.equal(limited.status(), 429)
  assert.match((await limited.json()).error, /Too many requests/)
})
