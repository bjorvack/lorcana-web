import { expect, test, type Page } from '@playwright/test';

/**
 * The dev-only driver main.ts exposes in development builds, shared by
 * the interaction specs (single global declaration for all spec files).
 */
export interface LorcanaDev {
  submitFirst(kind?: string): Promise<unknown>;
  submitPlayByDefinition(substr: string): Promise<unknown>;
  submitInkByDefinition(substr: string): Promise<unknown>;
  submitInkExcluding(exclusions: string[]): Promise<unknown>;
  answerChoices(): Promise<number>;
  queuePending(): number;
  autoStep(): Promise<number>;
  setAgent(seat: number, agent: string): void;
  pendingView(): Promise<unknown>;
  eventsSince(cursor: number): Promise<{ cursor: number; events: unknown[] }>;
  setPacing(ms: number): void;
  pause(): void;
  resume(): void;
  setAnimationStep(ms: number): void;
}

declare global {
  interface Window {
    __lorcanaDev?: LorcanaDev;
  }
}

export const submitFirst = (page: Page, kind?: string): Promise<unknown> =>
  page.evaluate((actionKind) => {
    const hook = window.__lorcanaDev;
    if (hook === undefined) throw new Error('dev hook missing');
    return hook.submitFirst(actionKind);
  }, kind);

export const submitPlayByDefinition = (page: Page, substr: string): Promise<unknown> =>
  page.evaluate((needle) => {
    const hook = window.__lorcanaDev;
    if (hook === undefined) throw new Error('dev hook missing');
    return hook.submitPlayByDefinition(needle);
  }, substr);

export const submitInkByDefinition = (page: Page, substr: string): Promise<unknown> =>
  page.evaluate((needle) => {
    const hook = window.__lorcanaDev;
    if (hook === undefined) throw new Error('dev hook missing');
    return hook.submitInkByDefinition(needle);
  }, substr);

export const submitInkExcluding = (page: Page, exclusions: string[]): Promise<unknown> =>
  page.evaluate((needles) => {
    const hook = window.__lorcanaDev;
    if (hook === undefined) throw new Error('dev hook missing');
    return hook.submitInkExcluding(needles);
  }, exclusions);

/** Answers pending bag/resolution choices without touching other actions. */
export const answerChoices = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const hook = window.__lorcanaDev;
    if (hook === undefined) throw new Error('dev hook missing');
    return hook.answerChoices();
  });

export const queuePending = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const hook = window.__lorcanaDev;
    if (hook === undefined) throw new Error('dev hook missing');
    return hook.queuePending();
  });

/** Drives a fresh game through both mulligans via the dedicated screen. */
export async function startedGame(
  page: Page,
  decks: [number, number] = [0, 0],
): Promise<ReturnType<Page['locator']>> {
  await page.goto('/lorcana-web/');
  await page.getByRole('button', { name: 'Start game' }).waitFor();
  if (decks[0] !== 0) {
    await page.locator('select[data-seat="1"]').selectOption(String(decks[0]));
  }
  if (decks[1] !== 0) {
    await page.locator('select[data-seat="2"]').selectOption(String(decks[1]));
  }
  await page.getByRole('button', { name: 'Start game' }).click();
  const board = page.locator('.board');
  await expect(board).toBeVisible();
  for (const seat of [1, 2]) {
    const overlay = page.locator('.mulligan');
    await expect(overlay).toContainText(`Seat ${seat} — mulligan`);
    await overlay.locator('.confirm').click();
  }
  await expect(page.locator('.mulligan')).toBeHidden();
  return board;
}

export const keepHand = async (page: Page): Promise<void> => {
  const overlay = page.locator('.mulligan');
  await expect(overlay).toBeVisible();
  await overlay.locator('.confirm').click();
};
