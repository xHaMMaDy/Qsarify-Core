import { expect, test } from "@playwright/test"

test.describe("public scientific surfaces", () => {
  test("landing page links to the real AD workflow without fabricated predictions", async ({ page }) => {
    await page.goto("/")

    await expect(page.getByRole("link", { name: /Open AD Predict/i })).toBeVisible()
    await expect(page.locator("body")).not.toContainText("Prediction: Active")
    await expect(page.locator("body")).not.toContainText("Prediction: Inactive")
  })

  test("AD prediction route opens the honest workflow without precomputed output", async ({ page }) => {
    await page.goto("/ADPredictModel")

    await expect(page.getByRole("heading", { name: /Alzheimer.?s Drug Screening/i })).toBeVisible()
    await expect(page.getByRole("tab", { name: "Single Compound" })).toBeVisible()
    await expect(page.locator("body")).not.toContainText("Prediction: Active")
    await expect(page.locator("body")).not.toContainText("Prediction: Inactive")
  })

  test("public Model Playground does not expose trusted model upload by default", async ({ page }) => {
    await page.goto("/ModelPlayground")

    await expect(page.getByText(/Trusted Model Playground/i)).toBeVisible()
    await expect(page.getByText(/Open AD Predict/i)).toBeVisible()
    await expect(page.locator('input[type="file"]')).toHaveCount(0)
  })

  test("ModelBench surfaces an unavailable model catalog instead of using stale fallback metadata", async ({ page }) => {
    await page.route("**/api/training/models-and-params", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "The training model catalog is unavailable." }),
      })
    })

    await page.goto("/ModelBench")
    await expect(page.getByText(/Model catalog unavailable/i)).toBeVisible()
  })

  test("client telemetry endpoint is disabled by default", async ({ request }) => {
    const response = await request.post("/api/logs/client", {
      data: { timestamp: new Date().toISOString(), level: "info", category: "ui", message: "test" },
    })

    expect(response.status()).toBe(404)
  })
})
