import { test, expect } from '@playwright/test';
import {
  submitFirst,
  submitPlayByDefinition,
  submitInkByDefinition,
  startedGame,
} from './dev';

test('an ordering request is arranged in the panel and submitted bottom-to-top', async ({ page }) => {
  // Seat 1 plays the Amber & Ruby Melody deck (Ariel triggers ordering).
  const board = await startedGame(page, [2, 0]);

  // Explicit ink targets keep Ariel – Spectacular Singer in hand.
  await submitInkByDefinition(page, 'stitch-new-dog');
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');
  await submitInkByDefinition(page, 'minnie-mouse-beloved-princess');
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');

  // Turn 3: the third ink pays for Ariel – Spectacular Singer.
  await submitInkByDefinition(page, 'minnie-mouse-always-classy');
  await submitPlayByDefinition(page, 'ariel-spectacular-singer');

  // Her trigger queues in the bag: the panel first asks which of the
  // chooser's own bag abilities resolves next.
  const panel = board.locator('[data-slot="choice-panel"]');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Pending effect');
  await panel.locator('.choice-option').first().click();

  // MUSICAL DEBUT may reveal a song from the looked-at cards into the
  // hand ("You may reveal"): the deck carries songs now, so the optional
  // Cards decision appears before the ordering. Decline it (the first
  // enumerated option chooses none) so all four cards remain to arrange.
  await expect(panel).toBeVisible();
  await panel.locator('.choice-option').first().click();

  // The ordering request: four looked-at cards, arranged bottom to top.
  await expect(panel.locator('.ordering-item')).toHaveCount(4);
  const items = panel.locator('.ordering-item');
  const first = await items.nth(0).boundingBox();
  const second = await items.nth(1).boundingBox();
  if (first === null || second === null) throw new Error('ordering items missing');

  // Drag the second item above the first: the arrangement is reversed.
  await page.mouse.move(second.x + second.width / 2, second.y + second.height / 2);
  await page.mouse.down();
  await page.mouse.move(second.x + second.width / 2, first.y + 4, { steps: 8 });
  await page.mouse.up();

  // Confirming maps the arrangement 1:1 to the enumerated permutation.
  await panel.locator('.confirm').click();
  await expect(panel).toBeHidden();
  // The game continues: the board is unlocked for the next decision.
  await expect(page.locator('.host-status')).toContainText('Seat 1');
  await expect(board.locator('.play-row.viewer-row .token', { hasText: 'Ariel' })).toHaveCount(1);
});
