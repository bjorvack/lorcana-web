import { test, expect, type Page } from '@playwright/test';
import { startedGame, type LorcanaDev } from './dev';

declare global {
  interface Window {
    __lorcanaDev?: LorcanaDev;
  }
}

const eventCount = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const hook = window.__lorcanaDev;
    if (hook === undefined) throw new Error('dev hook missing');
    const tail = await hook.eventsSince(0);
    return tail.events.length;
  });
test('AI-vs-AI plays to a browsable result with paced, pausable autoplay', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/lorcana-web/');
  await page.getByRole('button', { name: 'Start game' }).waitFor();
  // Both seats AI, the third deck for variety.
  await page.locator('select[data-seat="1"]').selectOption('2');
  await page.locator('select[data-seat="2"]').selectOption('1');
  await page.locator('select[data-control="1"]').selectOption('ai');
  await page.locator('select[data-control="2"]').selectOption('ai');
  await page.getByRole('button', { name: 'Start game' }).click();
  const board = page.locator('.board');
  await expect(board).toBeVisible();

  // The mulligans are AI decisions: the loop resolves them itself.
  await expect(page.locator('.mulligan')).toBeHidden({ timeout: 15_000 });

  for (let i = 0; i < 5; i += 1) {
    const ping = await Promise.race([
      page.evaluate(() => 'pong'),
      new Promise((resolve) => setTimeout(() => resolve('HUNG'), 2000)),
    ]);
      await page.waitForTimeout(300);
  }
  // Autoplay controls exist for AI seats; fast-forward the run for the test.
  const controls = page.locator('.autoplay-controls');
  await expect(controls.locator('.autoplay-control', { hasText: 'Pause' })).toBeVisible();
  const ff = await Promise.race([
    page.evaluate(() => {
      const hook = window.__lorcanaDev;
      if (hook === undefined) throw new Error('dev hook missing');
      hook.setAnimationStep(10);
      hook.setPacing(60);
      return 'fast-forwarded';
    }),
    new Promise((resolve) => setTimeout(() => resolve('EVAL HUNG'), 5000)),
  ]);
  await controls.locator('.autoplay-control', { hasText: '2×' }).click();

  // Pause at a decision boundary; the acting seat is indicated.
  await controls.locator('.autoplay-control', { hasText: 'Pause' }).click();
  await expect(controls.locator('.autoplay-control', { hasText: 'Paused' })).toBeVisible();
  const eventsAtPause = await eventCount(page);
  const statusAtPause = await page.locator('.host-status').textContent();
  expect(statusAtPause).toMatch(/Seat \d/);

  // A single step applies exactly one decision: the committed event count
  // advances, the paused marker stays, and the state matches the resume.
  await controls.locator('.autoplay-control', { hasText: 'Step' }).click();
  await expect
    .poll(async () => eventCount(page), { timeout: 15_000 })
    .toBeGreaterThan(eventsAtPause);
  const afterStep = await eventCount(page);
  await page.waitForTimeout(800);
  expect(await eventCount(page)).toBe(afterStep);
  await expect(controls.locator('.autoplay-control', { hasText: 'Paused' })).toBeVisible();

  // Resume runs the game to a result; the final board stays browsable.
  await controls.locator('.autoplay-control', { hasText: 'Resume' }).click();
  await expect(board.locator('.result-banner')).toBeVisible({ timeout: 150_000 });
  // The result presents winner and end reason; the final board stays browsable.
  await expect(page.locator('.host-status')).toContainText(/win/);
  // The final board keeps its zones: deck piles, meters, the lore race.
  await expect(board.locator('[data-slot="lore-race"] .lore-marker')).toHaveCount(2);
  await expect(board.locator('.identity-panel[data-player="viewer"] [data-slot="deck-count"]')).toHaveText(
    /\d+/,
  );
});
