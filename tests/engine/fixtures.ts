import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { SeatSpec } from '../../src/engine/session';

// Mirror of the engine's wasm-facade fixture at the pin
// (crates/lorcana-wasm/tests/fixtures/tiny-catalog.json): four vanilla
// Set-1 characters, two inks. Kept in-repo so headless tests run without
// the exported catalog; the catalog pipeline (3.1) carries the real set.
export const TINY_CATALOG: unknown[] = JSON.parse(
  readFileSync(fileURLToPath(new URL('./tiny-catalog.json', import.meta.url)), 'utf8'),
) as unknown[];

export const TINY_DECK_SLUGS = ['abu-mischievous-monkey', 'aladdin-cornered-swordsman'] as const;

export const deck = TINY_DECK_SLUGS.flatMap((slug) => Array.from({ length: 10 }, () => slug));

export const SEATS: SeatSpec[] = [
  { player: 1, deck },
  { player: 2, deck },
];
