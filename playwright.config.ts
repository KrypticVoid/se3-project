import { defineConfig, devices } from '@playwright/test'

// End-to-end tests run against the production build (`pnpm build` first), served the way Render serves
// it, with a fresh SQLite accounts file and the mock bank in the browser.
const PORT = 3100
const baseURL = `http://localhost:${PORT}`
// A second server with the live-bank flag on, talking to a stand-in bank API (e2e/fake-bank-api.mjs).
const LIVE_PORT = 3101
const BANK_PORT = 3201

// A Chromium already on the machine can stand in for Playwright's own download.
const chromium = process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: /(phone|live-bank)\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], launchOptions: chromium },
    },
    {
      name: 'live-bank',
      testMatch: /live-bank\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], launchOptions: chromium, baseURL: `http://localhost:${LIVE_PORT}` },
    },
    {
      // Pixel 7 is a Chromium device: touch, a phone-sized viewport and its pixel ratio.
      name: 'phone',
      testMatch: /(phone|accessibility)\.spec\.ts/,
      use: { ...devices['Pixel 7'], launchOptions: chromium },
    },
  ],
  webServer: [
    {
      command: 'node .output/server/index.mjs',
      url: `${baseURL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        PORT: String(PORT),
        // A throwaway pepper for throwaway accounts; never a real secret.
        ORORA_VAULT_SECRET: 'e2e-only-secret-not-for-production-0123456789',
        ORORA_DATA_DIR: '.data/e2e',
        ORORA_KEEP_AWAKE: 'false',
      },
    },
    {
      command: 'node e2e/fake-bank-api.mjs',
      port: BANK_PORT,
      reuseExistingServer: !process.env.CI,
      env: { FAKE_BANK_PORT: String(BANK_PORT), FAKE_BANK_KEY: 'e2e-bank-key' },
    },
    {
      command: 'node .output/server/index.mjs',
      url: `http://localhost:${LIVE_PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        PORT: String(LIVE_PORT),
        ORORA_VAULT_SECRET: 'e2e-only-secret-not-for-production-0123456789',
        ORORA_DATA_DIR: '.data/e2e-live',
        ORORA_KEEP_AWAKE: 'false',
        ORORA_FLAGS: 'live-bank=on',
        BANK_API_URL: `http://127.0.0.1:${BANK_PORT}/v1`,
        BANK_API_KEY: 'e2e-bank-key',
      },
    },
  ],
})
