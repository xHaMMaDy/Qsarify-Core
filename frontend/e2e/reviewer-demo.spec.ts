import { expect, test } from "@playwright/test"

test.describe("public reviewer demo", () => {
  test("loads without login and walks the synthetic fixture stations read-only", async ({ page }) => {
    const requestedUrls: string[] = []
    page.on("request", (request) => requestedUrls.push(request.url()))

    const response = await page.goto("/reviewer-demo.html")

    expect(response?.status()).toBe(200)
    const responseHeaders = await response?.allHeaders()
    expect(responseHeaders?.["content-security-policy"]).toContain("connect-src 'none'")
    expect(responseHeaders?.["content-security-policy"]).toContain("form-action 'none'")
    expect(responseHeaders?.["x-robots-tag"]).toContain("noindex")
    expect(responseHeaders?.["referrer-policy"]).toBe("no-referrer")

    await expect(page).toHaveURL(/\/reviewer-demo\.html$/)
    await expect(page.getByRole("heading", { name: "Explore a QSAR study workflow" })).toBeVisible()
    await expect(page.getByText("Synthetic fixture data", { exact: true })).toBeVisible()
    await expect(page.getByRole("navigation", { name: "Demo steps" }).getByRole("button")).toHaveCount(8)
    await expect(page.locator("form, input[type='file']")).toHaveCount(0)
    await expect(page.locator('a[href="/"]')).toHaveCount(0)

    const stationHeadings = [
      "Research question",
      "Evidence review",
      "Target assessment",
      "Dataset review",
      "Training setup preview",
      "Candidate review",
      "Prediction interface",
      "Deployment preview",
    ]

    const steps = page.getByRole("navigation", { name: "Demo steps" }).getByRole("button")
    for (let index = 0; index < stationHeadings.length; index += 1) {
      await steps.nth(index).click()
      await expect(page.getByRole("heading", { name: stationHeadings[index], exact: true })).toBeVisible()
      await expect(page.locator(".safety-panel")).toContainText("fictional records")
      if (index === 4) {
        await expect(page.getByRole("button", { name: "Training is disabled in this demo" })).toBeDisabled()
      }
      if (index === 7) {
        await expect(page.getByRole("button", { name: "Deployment is disabled in this demo" })).toBeDisabled()
      }
    }

    await expect(page.locator(".prediction-muted")).toHaveText("Preview unavailable")

    const forbiddenRequests = requestedUrls.filter((url) =>
      /\/api\/|supabase|openai|chembl|pubmed/i.test(url),
    )
    expect(forbiddenRequests).toEqual([])
    expect(requestedUrls.every((url) => url.startsWith("http://127.0.0.1:5001/"))).toBe(true)
  })

  test("server APIs reject anonymous study mutations and keep legacy training disabled", async ({ request }) => {
    const workspaceId = "11111111-1111-4111-8111-111111111111"
    const datasetId = "22222222-2222-4222-8222-222222222222"
    const artifactId = "33333333-3333-4333-8333-333333333333"
    const protectedMutations = [
      "/api/target-intelligence/workspaces",
      `/api/target-intelligence/workspaces/${workspaceId}/targets`,
      `/api/target-intelligence/workspaces/${workspaceId}/collection-jobs`,
      `/api/target-intelligence/workspaces/${workspaceId}/datasets`,
      `/api/target-intelligence/workspaces/${workspaceId}/training-runs`,
      `/api/target-intelligence/workspaces/${workspaceId}/deployments`,
    ]

    for (const endpoint of protectedMutations) {
      const response = await request.post(endpoint, { data: {} })
      expect(response.status(), `${endpoint} should reject anonymous writes`).toBe(401)
    }

    const artifactResponse = await request.get(
      `/api/target-intelligence/workspaces/${workspaceId}/artifacts/${artifactId}/download`,
    )
    expect(artifactResponse.status(), "anonymous users must not download model artifacts").toBe(401)

    const legacyTrainingResponse = await request.post(
      `/api/target-intelligence/workspaces/${workspaceId}/datasets/${datasetId}/train`,
      { data: {} },
    )
    expect(legacyTrainingResponse.status(), "legacy synchronous training stays retired").toBe(410)
  })

  test("fits desktop and phone widths without document-level horizontal overflow", async ({ page }, testInfo) => {
    const response = await page.goto("/reviewer-demo.html")
    expect(response?.status()).toBe(200)

    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.getByRole("heading", { name: "Explore a QSAR study workflow" })).toBeVisible()
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(desktopOverflow).toBe(false)
    await page.screenshot({ path: testInfo.outputPath("reviewer-demo-desktop.png"), fullPage: true })

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByRole("heading", { name: "Explore a QSAR study workflow" })).toBeVisible()
    await expect(page.locator(".rail-hint")).toBeVisible()
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(mobileOverflow).toBe(false)
    await page.screenshot({ path: testInfo.outputPath("reviewer-demo-mobile.png"), fullPage: true })
  })
})
