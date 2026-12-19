import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // View-model and visibility logic is pure; browser behaviour is covered by Playwright.
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
