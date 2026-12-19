import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  // The single dev server + wasm boot are the bottleneck; serial workers
  // keep the engine-driven specs deterministic.
  workers: 1,
  use: {
    baseURL: 'http://localhost:5173',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173/lorcana-web/',
    reuseExistingServer: true,
  },
});
