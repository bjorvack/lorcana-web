import { test, expect, type Page } from '@playwright/test';
import {
  submitFirst,
  submitPlayByDefinition,
  submitInkExcluding,
  answerChoices,
  startedGame,
  type LorcanaDev,
} from './dev';

declare global {
  interface Window {
    __lorcanaDev?: LorcanaDev;
  }
}

const arielHandCard = (page: Page) =>
  page.locator(
    '[data-slot="viewer-hand"] .hand-card.playable[data-card-id="ariel-spectacular-singer"]',
  );
const songCard = (page: Page) =>
  page.locator('[data-slot="viewer-hand"] .hand-card.playable[data-card-id="hakuna-matata"]');

// The engine hooks advance the game instantly while the board animates the
// resulting events, so the DOM can lag the engine by many events. Read the
// hand only once playback has drained and the board has unlocked.
const settled = async (page: Page): Promise<void> => {
  await expect(page.locator('.board')).not.toHaveClass(/locked/, { timeout: 30_000 });
};

test('a singer exerts to sing a song onto the board', async ({ page }) => {
  test.setTimeout(180_000);
  const board = await startedGame(page, [2, 0]);
  await page.evaluate(() => window.__lorcanaDev?.setAnimationStep(5));
  const arielToken = board.locator('.play-row.viewer-row .token', { hasText: 'Ariel' });

  // Turn by turn (seat 1's main phase): ink a card that is neither Ariel
  // nor the song; play Ariel when she becomes affordable; then when
  // Hakuna Matata (cost-4 song) is in hand and Ariel is ready, click the
  // sing affordance. The generic first-ink would eat the combo pieces,
  // so the ink target excludes them.
  let arielPlayed = false;
  let sang = false;
  for (let turn = 0; turn < 12 && !sang; turn += 1) {
    await answerChoices(page);
    await settled(page);

    // Ariel first: play her once three ink is down.
    if (!arielPlayed && (await arielHandCard(page).count()) >= 1) {
      await submitPlayByDefinition(page, 'ariel-spectacular-singer');
      arielPlayed = true;
      await expect(arielToken).toBeVisible();
      // Her entry trigger can open a choice; answer it before reading the hand.
      await answerChoices(page);
      await settled(page);
    }

    // The song's sing variant is its own enumerated affordance, labeled
    // by the card's declared play option.
    // The deck runs several copies, so more than one may be in hand.
    const songsInHand = await songCard(page).count();
    if (arielPlayed && songsInHand >= 1) {
      const singButton = songCard(page).first().locator('.affordance.play', { hasText: 'Sing' });
      if ((await singButton.count()) === 1) {
        await expect(arielToken.locator('.badge.exerted')).toBeHidden();
        const eventsBefore = await page.evaluate(async () => {
          const hook = window.__lorcanaDev;
          if (hook === undefined) throw new Error('dev hook missing');
          return (await hook.eventsSince(0)).events.length;
        });
        await singButton.click();

        // The song resolved via the sung cost: the singer is exerted, the
        // song went to the discard (actions never stay in play), and no
        // ink was spent on it. The hand's playable-copy count is not
        // asserted: other copies' affordability can change as it resolves.
        await expect(arielToken.locator('.badge.exerted')).toBeVisible({ timeout: 15_000 });
        await expect(
          board.locator('.identity-panel[data-player="viewer"] [data-slot="discard-count"]'),
        ).toHaveText('1');
        // No ink payment: a sing still commits a PaymentApplied — its
        // exerted-singer operation is a payment plan — so the check reads
        // each event's payment provenance (no ink resources used), and the
        // PlayedCard event announces the option the play actually used.
        const committed = (await page.evaluate(async (cursor) => {
          const hook = window.__lorcanaDev;
          if (hook === undefined) throw new Error('dev hook missing');
          return (await hook.eventsSince(cursor)).events;
        }, eventsBefore)) as Array<{
          kind?: string;
          play_option?: unknown;
          payment?: { used_ink_cards?: boolean; used_ink_drop_counters?: boolean };
        }>;
        const played = committed.find((event) => event.kind === 'PlayedCard');
        expect(played?.play_option).toBe('Sing');
        for (const payment of committed.filter((event) => event.kind === 'PaymentApplied')) {
          expect(payment.payment).toBeDefined();
          expect(payment.payment?.used_ink_cards).toBe(false);
          expect(payment.payment?.used_ink_drop_counters).toBe(false);
        }
        sang = true;
        break;
      }
    }

    if (sang) break;

    // Ink for the turn (never Ariel — she is the singer — nor the song,
    // which would otherwise be inked away before it could be sung), then
    // pass both seats. No generic plays: the first affordable card would
    // be the song itself, played for ink before it could be sung.
    try {
      await submitInkExcluding(page, ['ariel-spectacular-singer', 'hakuna-matata']);
    } catch {
      // The hand has no other inkable card this turn — pass instead.
    }
    await answerChoices(page);
    await submitFirst(page, 'EndTurn');
    await answerChoices(page);
    await submitFirst(page, 'EndTurn');
    await page.waitForTimeout(150);
  }

  if (!sang) throw new Error('the sing variant did not appear within the turn budget');
});
