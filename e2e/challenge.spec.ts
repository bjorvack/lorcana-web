import { test, expect } from '@playwright/test';
import { submitFirst, answerChoices, startedGame } from './dev';

test('challenge targeting shows the mutual preview before confirmation', async ({ page }) => {
  // Seat 1 plays the Amber & Ruby Melody deck; seat 2 the frontline.
  const board = await startedGame(page, [2, 0]);

  // Turn 1: both seats ink and pass.
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');

  // Turn 2: both seats ink and play a character (answering any triggers).
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'PlayCard');
  await answerChoices(page);
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'PlayCard');
  await answerChoices(page);
  await submitFirst(page, 'EndTurn');

  // Turn 3: seat 2 quests with their character, exerting it — CR 4.6.4.2
  // requires an exerted defender (verified engine-side against CR 2.3.0).
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Quest');
  await submitFirst(page, 'EndTurn');

  // Turn 4: seat 1 challenges the exerted defender.
  const challenger = board.locator('.play-row.viewer-row .token').first();
  await expect(challenger).toBeVisible();

  // Arming highlights the enumerated defenders only.
  await challenger.locator('.affordance.challenge').click();
  const targets = board.locator('.token.challenge-target');
  await expect(targets).toHaveCount(1);

  // Clicking the target opens the preview, not the submission.
  await targets.first().click();
  const preview = board.locator('[data-slot="challenge-preview"]');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText(/takes \d+ damage/);
  await expect(preview.locator('.confirm')).toBeVisible();

  // Cancel keeps the decision open; confirming submits the exact
  // enumerated action and the challenge resolves.
  await preview.locator('.cancel').click();
  await expect(preview).toBeHidden();
  await targets.first().click();
  await expect(preview).toBeVisible();
  await preview.locator('.confirm').click();

  // The challenge applied: the defender took damage or left play, and the
  // turn returned to the engine (no rejection).
  await expect(page.locator('.host-status')).toContainText('Seat 1');
  const defender = board.locator('.play-row.opponent-row .token').first();
  const damagedOrGone =
    (await defender.count()) === 0 || (await defender.locator('.badge.damage').count()) > 0;
  expect(damagedOrGone).toBe(true);
});
