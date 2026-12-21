import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * Content hash of everything under public/ (catalog, formats, decks, model,
 * art). Those files are served by plain URL, so a browser or the Pages CDN
 * may reuse an old copy; the client appends this to their URLs as `?v=…`
 * so a changed file always has a new URL, and an unchanged one keeps its
 * cached copy. (Vite already fingerprints the JS, CSS and wasm bundles.)
 */
function assetVersion(root = 'public'): string {
  const hash = createHash('sha256');
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else {
        hash.update(relative(root, path)).update('\0').update(readFileSync(path));
      }
    }
  };
  walk(root);
  return hash.digest('hex').slice(0, 12);
}

// GitHub Pages serves the site under the repository name.
export default defineConfig({
  base: '/lorcana-web/',
  define: {
    __ASSET_VERSION__: JSON.stringify(assetVersion()),
  },
  test: {
    // View-model and visibility logic is pure; browser behaviour is covered by Playwright.
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
