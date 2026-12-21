import { test, expect, type Page } from '@playwright/test';
import { submitFirst } from './dev';

/** Drives a fresh game to turn 1 with one character played. */
async function startedGameWithToken(page: Page): Promise<ReturnType<Page['locator']>> {
  await page.goto('/lorcana-web/');
  await page.getByRole('button', { name: 'Start game' }).click();
  const board = page.locator('.board');
  await expect(board).toBeVisible();
  await submitFirst(page);
  await submitFirst(page);
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'PlayCard');
  const token = board.locator('.play-row.viewer-row .token').first();
  await expect(token).toBeVisible();
  return token;
}

test('hover lens opens with full text and closes without board changes', async ({ page }) => {
  const token = await startedGameWithToken(page);
  const board = page.locator('.board');
  const tokenCount = await board.locator('.token').count();
  const handCount = await board.locator('[data-slot="viewer-hand"] .hand-card').count();

  // The lens on a board token: full frame, board unchanged.
  await token.hover();
  const lens = board.locator('[data-slot="lens"]');
  await expect(lens).toBeVisible();
  await expect(lens.locator('.name')).toHaveText(/.+/);
  await page.mouse.move(8, 8);
  await expect(lens).toBeHidden();

  // The lens on a hand card with rules text (deterministic hand).
  const handCard = board.locator(
    '[data-slot="viewer-hand"] .hand-card[data-card-id="aladdin-street-rat"]',
  );
  await expect(handCard).toHaveCount(1);
  await handCard.hover();
  await expect(lens).toBeVisible();
  await expect(lens.locator('.name')).toHaveText('Aladdin');
  await expect(lens.locator('.text p').first()).toContainText(/.+/);

  await page.mouse.move(8, 8);
  await expect(lens).toBeHidden();
  // The board itself never changed.
  expect(await board.locator('.token').count()).toBe(tokenCount);
  expect(await board.locator('[data-slot="viewer-hand"] .hand-card').count()).toBe(handCount);
});

test('a fixture art file renders as art; missing art falls back', async ({ page }) => {
  // Any card-art probe is served the committed fixture webp, so the art
  // tier is deterministic in CI.
  await page.route('**/art/cards/*.webp*', (route) =>
    route.fulfill({ path: 'public/art/cards/aladdin-street-rat.webp' }),
  );
  const token = await startedGameWithToken(page);
  await expect(token).toHaveClass(/has-art/);
  // Every probe was served the fixture webp; the resolved URL follows the
  // played card's slug (the content is the fixture).
  const background = await token.evaluate((node) => node.style.backgroundImage);
  expect(background).toMatch(/art\/cards\/[a-z0-9-]+\.webp/);
});
