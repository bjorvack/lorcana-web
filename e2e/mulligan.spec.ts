import { test, expect } from '@playwright/test';

test('mulligan: selected cards go back and the hand redraws to seven', async ({ page }) => {
  await page.goto('/lorcana-web/');
  await page.getByRole('button', { name: 'Start game' }).click();
  const board = page.locator('.board');
  await expect(board).toBeVisible();

  // Seat 1: select two cards, confirm — the hand redraws to seven.
  const overlay = page.locator('.mulligan');
  await expect(overlay).toContainText('Seat 1 — mulligan');
  await overlay.locator('.mulligan-card').nth(0).click();
  await overlay.locator('.mulligan-card').nth(1).click();
  await expect(overlay.locator('.confirm')).toHaveText('Mulligan 2 card(s)');
  await overlay.locator('.confirm').click();

  // Seat 2: their hand is not visible from seat 1; keep only.
  await expect(overlay).toContainText('Seat 2 — mulligan');
  await expect(overlay.locator('.mulligan-card')).toHaveCount(0);
  await overlay.locator('.confirm').click();
  await expect(overlay).toBeHidden();

  // The hand is seven again; the two mulliganed cards went to the deck
  // bottom and two were redrawn, so the deck still shows 60 - 7 = 53.
  await expect(board.locator('[data-slot="viewer-hand"] .hand-card')).toHaveCount(7);
  await expect(board.locator('.identity-panel[data-player="viewer"] [data-slot="deck-count"]')).toHaveText(
    '53',
  );
  await expect(page.locator('.host-status')).toContainText('Seat 1');
});

test('mulligan: confirming with an empty selection keeps the hand', async ({ page }) => {
  await page.goto('/lorcana-web/');
  await page.getByRole('button', { name: 'Start game' }).click();
  const overlay = page.locator('.mulligan');
  await expect(overlay).toContainText('Seat 1 — mulligan');
  await expect(overlay.locator('.confirm')).toHaveText('Keep hand');
  await overlay.locator('.confirm').click();

  // Seat 2's mulligan next, then the game starts with the kept hand.
  await expect(overlay).toContainText('Seat 2 — mulligan');
  await overlay.locator('.confirm').click();
  const board = page.locator('.board');
  await expect(board.locator('[data-slot="viewer-hand"] .hand-card')).toHaveCount(7);
  await expect(board.locator('.identity-panel[data-player="viewer"] [data-slot="deck-count"]')).toHaveText(
    '53',
  );
});
