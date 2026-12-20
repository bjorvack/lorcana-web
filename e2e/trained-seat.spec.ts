import { test, expect } from '@playwright/test';

test('a trained seat fetches the model lazily and the AI plays', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/lorcana-web/');
  await page.getByRole('button', { name: 'Start game' }).waitFor();

  // Seat 1: the melody deck + the trained model; seat 2: heuristic.
  await page.locator('select[data-seat="1"]').selectOption('2');
  await page.locator('select[data-control="1"]').selectOption('ai-trained');
  await page.locator('select[data-control="2"]').selectOption('ai');
  await page.getByRole('button', { name: 'Start game' }).click();

  // The lazy download is announced, then the board renders and the
  // trained agent plays inside the engine (mulligan + turns) without
  // human input.
  const board = page.locator('.board');
  await expect(board).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.mulligan')).toBeHidden({ timeout: 60_000 });

  // Real progress: the trained agent and the heuristic commit decisions —
  // the history (fed by the event tail) grows past the opening draws.
  await expect
    .poll(async () => board.locator('.history-entry').count(), {
      timeout: 60_000,
      intervals: [500],
    })
    .toBeGreaterThan(4);
  await expect(page.locator('.host-status')).not.toContainText('Something went wrong');
});
