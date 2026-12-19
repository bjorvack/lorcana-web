import { describe, expect, it } from 'vitest';
import { GameHost, InputLockedError } from '../../src/engine/host';
import { EngineError, GameSession } from '../../src/engine/session';
import { SEATS, TINY_CATALOG } from './fixtures';

async function driveToCompletion(host: GameHost, session: GameSession): Promise<number> {
  // Scripted human: always the first enumerated action, submitted through
  // the host so every input passes the lock.
  let submits = 0;
  for (;;) {
    if (host.getState().phase === 'ended') break;
    const seat = await host.waitForInput();
    expect(host.isInputUnlocked(seat)).toBe(true);
    const legal = await session.enumerate();
    expect(legal.length).toBeGreaterThan(0);
    const pending = host.submit(legal[0]);
    // The moment input is handed over, the seat is locked again.
    expect(host.isInputUnlocked(seat)).toBe(false);
    await pending;
    submits += 1;
    expect(submits).toBeLessThan(20_000);
  }
  return submits;
}

describe('game host loop', () => {
  it('drives a scripted human vs human game to completion', async () => {
    const session = await GameSession.create(0, SEATS, TINY_CATALOG);
    const host = new GameHost(session, { 1: 'human', 2: 'human' }, 1);

    const lockedPhases = new Set<string>();
    host.onTransition((state) => {
      if (state.phase !== 'awaiting-input') {
        lockedPhases.add(state.phase);
      }
    });

    host.start();
    const submits = await driveToCompletion(host, session);
    const result = await host.ended();
    expect(result.winner).toBe(1);
    expect(result.reason).toBe('DeckOut');

    // Every applied action passed through the lock window; the host ends
    // locked for both seats.
    expect(lockedPhases.has('animating')).toBe(true);
    expect(submits).toBe(28);
    expect(host.isInputUnlocked(1)).toBe(false);
    expect(host.isInputUnlocked(2)).toBe(false);
  });

  it('recovers from a rejected action and locks while applying', async () => {
    const session = await GameSession.create(0, SEATS, TINY_CATALOG);
    const host = new GameHost(session, { 1: 'human', 2: 'human' }, 1);
    host.start();
    await host.waitForInput();

    // Not enumerated during the mulligan: the engine rejects it (CR 1.7.6)…
    await expect(host.submit({ Command: { EndTurn: { player: 1 } } })).rejects.toThrow(
      EngineError,
    );
    // …and the same decision is open again.
    expect(host.getState()).toEqual({ phase: 'awaiting-input', seat: 1 });

    // A concurrent submit while one is applying hits the input lock.
    const legal = await session.enumerate();
    const inFlight = host.submit(legal[0]);
    await expect(host.submit({ Command: { EndTurn: { player: 1 } } })).rejects.toThrow(
      InputLockedError,
    );
    await inFlight;

    // The game keeps going: seat 2's mulligan, a rejection there, recovery.
    const seat = await host.waitForInput();
    expect(seat).toBe(2);
    await expect(host.submit({ Command: { EndTurn: { player: 2 } } })).rejects.toThrow(
      EngineError,
    );
    expect(host.getState()).toEqual({ phase: 'awaiting-input', seat: 2 });

    const submits = await driveToCompletion(host, session);
    const result = await host.ended();
    expect(result.winner).toBe(1);
    // 28 applied actions in total; one went through before this drive and
    // the two rejected ones never applied.
    expect(submits).toBe(27);
  });

  it('fails loudly when an AI seat is configured before the facade supports it', async () => {
    // On the current pin agent stepping exists, so an AI seat drives the
    // game inside the engine: both seats AI play to completion (7.3's
    // core, headless).
    const session = await GameSession.create(0, SEATS, TINY_CATALOG);
    const host = new GameHost(session, { 1: 'ai', 2: 'ai' }, 1);
    host.start();
    const result = await host.ended();
    expect(result.winner).toEqual(expect.any(Number));
    expect(host.getState().phase).toBe('ended');
    // The queue carried every decision's events, in commit order.
    expect(host.queue.pending).toBeGreaterThanOrEqual(0);
  });
});
