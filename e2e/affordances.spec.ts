import { test, expect } from '@playwright/test';
import { submitFirst, startedGame } from './dev';

test('affordances mirror the enumeration: ink and play on hand cards, end turn', async ({ page }) => {
  const board = await startedGame(page);

  // Turn 1: inkable cards show the ink affordance; plays only on
  // affordable cards; the end-turn control is present.
  const inkable = board.locator('[data-slot="viewer-hand"] .hand-card.inkable');
  const playable = board.locator('[data-slot="viewer-hand"] .hand-card.playable');
  await expect(inkable.first()).toBeVisible();
  const inkableCount = await inkable.count();
  const playableCount = await playable.count();
  expect(playableCount).toBeLessThanOrEqual(inkableCount);
  await expect(board.locator('.affordance.end-turn')).toBeVisible();

  // The uninked reminder: a ghost droplet while the once-per-turn ink is
  // available; it disappears once this turn's ink is spent.
  await expect(board.locator('.identity-panel[data-player="viewer"] .meter .drop.ghost')).toHaveCount(1);

  // The ink affordance submits exactly the enumerated action (6.2 click
  // path): the meter gains one droplet and the hand shrinks by one.
  const firstInk = inkable.first();
  await firstInk.locator('.affordance.ink').click();
  await expect(board.locator('.identity-panel[data-player="viewer"] .meter .drop')).toHaveCount(1);
  await expect(board.locator('[data-slot="viewer-hand"] .hand-card')).toHaveCount(6);
  await expect(board.locator('.identity-panel[data-player="viewer"] .meter .drop.ghost')).toHaveCount(0);
});

test('no affordance appears for actions the engine did not enumerate', async ({ page }) => {
  const board = await startedGame(page);

  // Turn 1: seat 1 inks and ends; seat 2 mirrors; turn 2: play a
  // character. The played character is drying this turn — the engine
  // enumerates no quest for it, so no quest affordance may appear
  // (Reckless-equivalent).
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'PlayCard');

  const playedToken = board.locator('.play-row.viewer-row .token').first();
  await expect(playedToken).toBeVisible();
  await expect(playedToken.locator('.badge.drying')).toBeVisible();
  // Whatever the drying character's state, questing is not enumerated on
  // it this turn — so no quest button may exist.
  expect(await playedToken.locator('.affordance.quest').count()).toBe(0);
  // The opponent row (no characters yet) offers no affordances at all.
  await expect(board.locator('.play-row.opponent-row .affordance')).toHaveCount(0);
});

test('the board locks during the other seat\u2019s turn', async ({ page }) => {
  const board = await startedGame(page);
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');

  // Seat 2 is human (hot-seat bootstrap): the status names it, the
  // viewer's affordances are cleared, and the board stays locked until
  // seat 2 acts.
  await expect(page.locator('.host-status')).toContainText('Seat 2 to act');
  await expect(board.locator('.affordance.end-turn')).toHaveCount(0);
  await expect(board.locator('.hand-card.inkable')).toHaveCount(0);
});
