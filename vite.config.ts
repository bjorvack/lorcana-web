import { defineConfig } from 'vitest/config';

// GitHub Pages serves the site under the repository name.
export default defineConfig({
  base: '/lorcana-web/',
  test: {
    // View-model and visibility logic is pure; browser behaviour is covered by Playwright.
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
