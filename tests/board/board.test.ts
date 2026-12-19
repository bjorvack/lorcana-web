import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildBoard } from '../../src/board/board';
import { indexCatalog, type GameView } from '../../src/board/types';
import { TINY_CATALOG } from '../engine/fixtures';

const catalog = indexCatalog(TINY_CATALOG as never);
const fixture = (name: string): GameView =>
  JSON.parse(
    readFileSync(fileURLToPath(new URL(`fixtures/${name}.json`, import.meta.url)), 'utf8'),
  ) as GameView;

describe('board view-model over fixture views', () => {
  it('opening hand: full frames for the viewer, count-only for the opponent', () => {
    const board = buildBoard(fixture('opening-hand'), catalog, 1);
    expect(board.hand.length).toBe(7);
    for (const card of board.hand) {
      expect(card.definition.cost).toBeGreaterThanOrEqual(0);
      expect(card.definition.inks.length).toBeGreaterThan(0);
      expect(card.definition.name.name.length).toBeGreaterThan(0);
    }
    expect(board.opponentHandCount).toBe(7);
    // The deck leak is invisible to the model: counts only, no faces.
    for (const panel of board.players) {
      expect(panel.deckCount).toBe(13);
      expect(panel.handCount).toBe(7);
    }
    expect(board.rows.viewer).toEqual([]);
    expect(board.rows.opponent).toEqual([]);
    expect(board.turn).toEqual({ number: 1, phase: 'Main', activePlayer: 1 });
  });

  it('mid-game: inkwell meter tiers and effective token stats', () => {
    const board = buildBoard(fixture('mid-game'), catalog, 1);
    const viewerPanel = board.players.find((panel) => panel.id === 1);
    expect(viewerPanel?.inkwell.total).toBe(2);
    // The knowledge tiers (CR 4.2.1.1): hand-inked cards are public — the
    // drops carry identities — with public exertion status (CR 7.5.4).
    const drops = viewerPanel?.inkwell.drops ?? [];
    for (const drop of drops) {
      expect(drop.definitionId).toEqual(expect.stringMatching(/^[a-z-]+$/));
      expect(typeof drop.exerted).toBe('boolean');
    }
    expect(drops.some((drop) => drop.exerted === true)).toBe(true);
    expect(board.rows.viewer.length).toBe(1);
    const token = board.rows.viewer[0];
    expect(token?.kind).toBe('character');
    // Effective stats come from the object view; this token is unmodified,
    // so they equal the definition's printed values.
    const definition = (TINY_CATALOG as Array<{ id: string; kind: object }>).find(
      (card) => card.id === token?.definitionId,
    );
    if (definition === undefined) throw new Error('token definition missing from the catalog');
    const character = (definition as unknown as {
      kind: { Character: { strength: number; willpower: number; lore: number } };
    }).kind.Character;
    expect(token?.stats).toEqual({
      strength: character.strength,
      willpower: character.willpower,
      lore: character.lore,
    });
    expect(token?.ready).toBe(true);
    // Played this turn: still drying (the fixture state).
    expect(token?.drying).toBe(true);
    // The opponent row is empty at this state; their hand is count-only.
    expect(board.rows.opponent).toEqual([]);
    expect(board.opponentHandCount).toBeGreaterThan(0);
  });

  it('quested: lore totals advance on the shared track', () => {
    const board = buildBoard(fixture('quested'), catalog, 1);
    const lore = Object.fromEntries(board.players.map((panel) => [panel.id, panel.lore]));
    expect(lore).toEqual({ 1: 2, 2: 0 });
    expect(board.rows.viewer.length + board.rows.opponent.length).toBe(3);
  });

  it('challenge: mutual banish feeds the public discard piles', () => {
    const before = buildBoard(fixture('challenge'), catalog, 1);
    expect(before.rows.viewer.length + before.rows.opponent.length).toBe(4);

    const after = buildBoard(fixture('post-challenge'), catalog, 1);
    expect(after.rows.viewer.length + after.rows.opponent.length).toBe(2);
    for (const panel of after.players) {
      expect(panel.discardCount).toBe(1);
      expect(panel.discard).toEqual(['aladdin-cornered-swordsman']);
    }
  });

  it('exerted and damaged tokens carry their state', () => {
    // Synthetic object state: the fixture game banishes outright, so the
    // damage/exert table comes from a crafted view slice.
    const base = fixture('mid-game');
    const entries = Object.entries(base.objects);
    const objectId = entries[0]?.[0];
    const object = entries[0]?.[1];
    if (objectId === undefined || object === undefined) throw new Error('fixture has no objects');
    const view: GameView = {
      ...base,
      objects: { [objectId]: { ...object, ready: false, drying: true, damage: 2 } },
    };
    const board = buildBoard(view, catalog, 1);
    const token = board.rows.viewer[0];
    expect(token?.ready).toBe(false);
    expect(token?.drying).toBe(true);
    expect(token?.damage).toBe(2);
  });

  it('filters modifiers onto their target tokens', () => {
    const base = fixture('mid-game');
    const [objectId] = Object.keys(base.objects);
    if (objectId === undefined) throw new Error('fixture has no objects');
    const view: GameView = {
      ...base,
      modifiers: [
        { target: Number(objectId), characteristic: 'Strength', operation: 'Add', amount: 2 },
        { target: 9999, characteristic: 'Strength', operation: 'Add', amount: 5 },
      ],
    };
    const board = buildBoard(view, catalog, 1);
    expect(board.rows.viewer[0]?.modifiers.length).toBe(1);
    expect(board.rows.viewer[0]?.modifiers[0]?.amount).toBe(2);
  });

  it('maps strip chips and history entries from the extras', () => {
    const board = buildBoard(fixture('mid-game'), catalog, 1, {
      bag: [{ effectId: 'effect-7', sourceDefinitionId: 'abu-mischievous-monkey' }],
      events: [{ seq: 3, kind: 'card-moved', text: 'Abu was inked' }],
    });
    expect(board.strip).toEqual([
      { effectId: 'effect-7', sourceDefinitionId: 'abu-mischievous-monkey' },
    ]);
    expect(board.history).toEqual([{ seq: 3, kind: 'card-moved', text: 'Abu was inked' }]);
  });

  it('labels panels and marks the active seat', () => {
    const board = buildBoard(fixture('mid-game'), catalog, 2, {
      labels: { 1: 'Frontline', 2: 'Vanguard' },
    });
    expect(board.players.map((panel) => panel.label)).toEqual(['Frontline', 'Vanguard']);
    expect(board.players.map((panel) => panel.isViewer)).toEqual([false, true]);
    expect(board.players.find((panel) => panel.isActive)?.id).toBe(
      fixture('mid-game').turn.active_player,
    );
    // The viewer's perspective flips the rows: their tokens are their own.
    expect(board.rows.viewer.every((token) => token.controller === 2)).toBe(true);
  });
});
