import { describe, expect, it } from 'vitest';
import { EngineError, GameSession } from '../../src/engine/session';
import { SEATS, TINY_CATALOG } from './fixtures';

// Recorded from the pinned facade (engine-pin.json) driving seed 0 with
// first-action agents on the mirrored tiny decks — the same conditions the
// engine's parity test asserts natively (crates/lorcana-wasm/tests/parity.rs).
const RECORDED = { winner: 1, steps: 28 };

describe('game session lifecycle', () => {
  it('drives a full first-action game headlessly', async () => {
    const session = await GameSession.create(0, SEATS, TINY_CATALOG);
    let steps = 0;
    for (;;) {
      const seat = await session.awaiting();
      if (seat === null) break;
      const legal = await session.enumerate();
      expect(legal.length).toBeGreaterThan(0);
      await session.submit(legal[0]);
      steps += 1;
      expect(steps).toBeLessThan(20_000);
    }
    const result = await session.result();
    expect(result).toEqual({ winner: RECORDED.winner, reason: expect.any(String) });
    expect(steps).toBe(RECORDED.steps);
  });

  it('reports the awaiting seat and a per-seat view', async () => {
    const session = await GameSession.create(0, SEATS, TINY_CATALOG);
    const seat = await session.awaiting();
    expect(seat).toEqual(expect.any(Number));
    const view = (await session.viewFor(seat as number)) as {
      turn: { phase: string; number: number };
      lore: Record<string, number>;
      instances: Record<string, unknown>;
    };
    expect(view.turn.phase).toBe('Main');
    expect(Object.keys(view.lore).sort()).toEqual(['1', '2']);
    // Twenty-card decks, seven-card opening hands pending mulligan.
    expect(Object.keys(view.instances).length).toBeGreaterThan(0);
  });

  it('rejects a fabricated action without state change (CR 1.7.6)', async () => {
    const session = await GameSession.create(0, SEATS, TINY_CATALOG);
    const before = await session.turnState();
    // An EndTurn command during the pending mulligan is not enumerated.
    await expect(
      session.submit({ Command: { EndTurn: { player: 1 } } }),
    ).rejects.toThrow(EngineError);
    expect(await session.turnState()).toEqual(before);
  });
});
