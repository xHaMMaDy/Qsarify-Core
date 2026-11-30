import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./e2e",
  testMatch: "reviewer-demo.spec.ts",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  reporter: "line",
  use: {
    baseURL: "http://127.0.0.1:5001",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm dev",
    url: "http://127.0.0.1:5001",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      // Keep API auth checks hermetic: route handlers receive the server's
      // dummy anonymous Supabase client and cannot call the configured project.
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      OPENROUTER_API_KEY: "",
      OPENAI_API_KEY: "",
      AZURE_OPENAI_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      TARGET_INTELLIGENCE_LLM_ENABLED: "false",
      NEXT_PUBLIC_ALLOW_TRUSTED_MODEL_UPLOAD: "false",
    },
  },
})
