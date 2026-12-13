import { defineConfig } from '@playwright/test'

// UI tests against an isolated backend on :1113 (see e2e/start-server.mjs).
// Uses the installed Chrome (channel 'chrome'), no browser download.
// Guide: docs/playwright-chrome-mcp.md. `npm run build` first — the server
// serves ../static.
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.js',   // not *.spec.js — Vitest would pick those up
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:1113',
    channel: 'chrome',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'sempit', use: { viewport: { width: 768, height: 1024 } } },
    { name: 'hp', use: { viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'node e2e/start-server.mjs',
    url: 'http://localhost:1113/api/stocks',
    timeout: 180_000,
    reuseExistingServer: false,
  },
})
