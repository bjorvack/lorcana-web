import { test, expect } from '@playwright/test';
import { startedGame } from './dev';

test('page responsiveness under the AI loop', async ({ page }) => {
  test.setTimeout(60_000);
  page.on('pageerror', (err) => console.log('PAGEEXCEPTION:', err.message));
  await page.goto('/lorcana-web/');
  await page.getByRole('button', { name: 'Start game' }).waitFor();
  await page.locator('select[data-seat="1"]').selectOption('2');
  await page.locator('select[data-seat="2"]').selectOption('1');
  await page.locator('select[data-control="1"]').selectOption('ai');
  await page.locator('select[data-control="2"]').selectOption('ai');
  await page.getByRole('button', { name: 'Start game' }).click();
  const board = page.locator('.board');
  await expect(board).toBeVisible();
  for (let i = 0; i < 6; i += 1) {
    const status = await Promise.race([page.locator('.host-status').textContent(), new Promise((resolve) => setTimeout(() => resolve('LOCATOR TIMEOUT'), 3000))]) as string;
    let ping = 'ok';
    try {
      ping = await Promise.race([
        page.evaluate(() => 'pong'),
        new Promise((resolve) => setTimeout(() => resolve('HUNG'), 3000)),
      ]) as string;
    } catch {
      ping = 'EVAL ERROR';
    }
    console.log(`t${i}: status=${status} ping=${ping}`);
    await page.waitForTimeout(1500);
  }
});
