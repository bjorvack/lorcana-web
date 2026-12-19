import { test, expect } from '@playwright/test';
import {
  submitFirst,
  submitPlayByDefinition,
  submitInkByDefinition,
  answerChoices,
  startedGame,
  type LorcanaDev,
} from './dev';

declare global {
  interface Window {
    __lorcanaDev?: LorcanaDev;
  }
}

test('a shift play is driven from the bundled decks onto its same-name target', async ({ page }) => {
  const board = await startedGame(page);

  // Turn 1: ink a card that is not the shift target, pass. (The ink
  // targets are explicit so the deterministic deal keeps Aladdin –
  // Street Rat playable.)
  await submitInkByDefinition(page, 'goons-maleficents-underlings');
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');

  // Turn 2: second ink; turn 3: third ink + play Aladdin – Street Rat.
  await submitInkByDefinition(page, 'sergeant-tibbs-courageous-cat');
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');
  await submitInkByDefinition(page, 'lefou-instigator');
  await submitPlayByDefinition(page, 'aladdin-street-rat');
  // Street Rat's triggered ability queues a bag choice; answer it.
  await answerChoices(page);
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');

  // Turn 4: fourth ink (Simba); turn 5: fifth ink (Donald) makes the
  // shift payable — explicit targets keep Aladdin – Heroic Outlaw in hand.
  await submitInkByDefinition(page, 'simba-future-king');
  await submitFirst(page, 'EndTurn');
  await submitFirst(page, 'Ink');
  await submitFirst(page, 'EndTurn');
  await submitInkByDefinition(page, 'donald-duck-boisterous-fowl');

  const streetRat = board.locator('.play-row.viewer-row .token', {
    hasText: 'Aladdin',
  });
  await expect(streetRat).toHaveCount(1);

  // The shift variant is an enumerated play affordance on the hand card.
  const shiftCard = board.locator(
    '[data-slot="viewer-hand"] .hand-card.playable[data-card-id="aladdin-heroic-outlaw"]',
  );
  await expect(shiftCard).toHaveCount(1);
  await shiftCard.locator('.affordance.play').click();

  // The shift resolved onto its same-name target: one Aladdin token,
  // stack depth 2.
  await expect(streetRat).toHaveCount(1);
  await expect(board.locator('.play-row.viewer-row .token .badge.depth')).toHaveText('×2');
});
