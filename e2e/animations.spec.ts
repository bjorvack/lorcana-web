import { test, expect } from '@playwright/test';
import { submitFirst, queuePending } from './dev';

test('animations play from the event stream and lock input until drained', async ({ page }) => {
  await page.goto('/lorcana-web/');
  await page.getByRole('button', { name: 'Start game' }).click();
  const board = page.locator('.board');
  await expect(board).toBeVisible();

  // Both mulligans: keep the hands.
  await submitFirst(page);
  await submitFirst(page);
  await expect(board.locator('[data-slot="viewer-hand"] .hand-card')).toHaveCount(7);

  // A play action (ink): the card moves hand → inkwell.
  await submitFirst(page, 'Ink');

  // The queue drains and the lock releases: the meter gained its droplet,
  // the hand lost the card, and nothing is pending.
  await expect(board.locator('.identity-panel[data-player="viewer"] .meter .drop')).toHaveCount(1);
  await expect(board.locator('[data-slot="viewer-hand"] .hand-card')).toHaveCount(6);
  await expect(board).not.toHaveClass(/locked/);
  expect(await queuePending(page)).toBe(0);
});
