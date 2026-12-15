import { defineConfig } from '@playwright/test'
const workbench = 'http://127.0.0.1:4310'
const standalone = 'http://127.0.0.1:4311'
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 8000 },
  workers: 1,
  forbidOnly: true,
  use: {
    baseURL: workbench,
    browserName: 'chromium',
    viewport: { width: 1440, height: 920 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 8000,
  },
  webServer: [
    {
      command: 'node apps/workbench/dist/server.js',
      url: workbench + '/healthz',
      reuseExistingServer: false,
    },
    {
      command: 'node apps/standalone/dist/server.js',
      url: standalone + '/healthz',
      reuseExistingServer: false,
      env: {
        PORT: '4311',
        HOST: '127.0.0.1',
        GONJA_ORIGIN: standalone,
        GONJA_ADMIN_USER: 'admin',
        GONJA_ADMIN_PASSWORD: 'gonja-browser-tests',
        GONJA_LOCAL: '1',
        SQLITE_PATH: ':memory:',
        DATABASE_URL: '',
        GONJA_PROFILES_FILE: '',
        GONJA_PROFILES: '',
        GONJA_ADMIN_PASSWORD_FILE: '',
      },
    },
  ],
})
