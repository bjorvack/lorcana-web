import { test, expect } from '@playwright/test';

test('renders a started game with zones, counts, and meter state', async ({ page }) => {
  await page.goto('/lorcana-web/');
  await expect(page.getByRole('heading', { name: 'Lorcana' })).toBeVisible();

  await page.getByRole('button', { name: 'Start game' }).click();
  const board = page.locator('.board');
  await expect(board).toBeVisible();

  // Identity panels: the D5 layout with the viewer at the bottom edge.
  const viewerPanel = board.locator('.identity-panel[data-player="viewer"]');
  const opponentPanel = board.locator('.identity-panel[data-player="opponent"]');
  await expect(viewerPanel.locator('[data-slot="name"]')).toHaveText('Seat 1');
  await expect(opponentPanel.locator('[data-slot="name"]')).toHaveText('Seat 2');

  // Opening counts: 60-card bundled decks, 7-card hands pending the mulligans.
  await expect(viewerPanel.locator('[data-slot="deck-count"]')).toHaveText('53');
  await expect(viewerPanel.locator('[data-slot="hand-count"]')).toHaveText('7');
  await expect(opponentPanel.locator('[data-slot="deck-count"]')).toHaveText('53');
  await expect(opponentPanel.locator('[data-slot="hand-count"]')).toHaveText('7');

  // The opponent's hand is backs only; the viewer's hand is frames.
  const backs = board.locator('[data-slot="opponent-hand"]');
  await expect(backs).toContainText('🂠');
  await expect(board.locator('[data-slot="viewer-hand"] .hand-card')).toHaveCount(7);

  // Inkwell meters exist and start empty; the lore race shows both seats.
  await expect(viewerPanel.locator('[data-slot="meter"]')).toBeVisible();
  await expect(opponentPanel.locator('[data-slot="meter"]')).toBeVisible();
  await expect(board.locator('[data-slot="lore-race"] .lore-marker')).toHaveCount(2);
  await expect(board.locator('[data-slot="lore-race"]')).toContainText('Seat 1: 0/20');

  // History panel and resolution strip are present (empty at the start).
  await expect(board.locator('[data-slot="history-panel"]')).toBeVisible();
  await expect(board.locator('[data-slot="strip"]')).toBeVisible();

  // The host waits on seat 1's mulligan.
  await expect(page.locator('.host-status')).toHaveText('Seat 1 to act');
});
