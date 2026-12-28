import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4186/assets/'
export default defineConfig({
  testDir: 'tests/e2e', workers: 2, fullyParallel: true, timeout: 90000,
  use: { channel: 'msedge', baseURL, actionTimeout: 10000 },
  webServer: { command: 'node scripts/serve.ts dist/android 4186 /assets/', url: baseURL },
})
