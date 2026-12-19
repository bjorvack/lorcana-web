import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildBoard, parseKeywords } from '../../src/board/board';
import { indexCatalog, type CardDefinition, type CardInstanceView, type GameView } from '../../src/board/types';

// The real exported catalog carries keywords and abilities the tiny
// fixture lacks; the visual model tests run against it.
const catalogPath = fileURLToPath(new URL('../../public/catalog/set1.json', import.meta.url));
const DEFINITIONS: CardDefinition[] = JSON.parse(readFileSync(catalogPath, 'utf8')) as CardDefinition[];
const catalog = indexCatalog(DEFINITIONS);

const byId = (id: string): CardDefinition => {
  const definition = DEFINITIONS.find((candidate) => candidate.id === id);
  if (definition === undefined) throw new Error(`unknown fixture card ${id}`);
  return definition;
};

/** A minimal view with one in-play object showing `cardId`. */
const viewWithObject = (cardId: string, modifiers: GameView['modifiers'] = []): GameView => ({
  players: { players: [1, 2], active: 0 },
  turn: { active_player: 1, number: 2, phase: 'Main' },
  lore: { 1: 0, 2: 0 },
  instances: {
    100: {
      owner: 1,
      controller: 1,
      location: { zone: 'Play', owner: 1 },
      definition_id: cardId,
      visibility: 'FaceUp',
    },
  },
  objects: {
    50: {
      controller: 1,
      ready: true,
      drying: false,
      damage: 0,
      top_instance: 100,
      depth: 1,
    },
  },
  modifiers,
});

describe('card summaries (5.1)', () => {
  it('keyword badges parse from the engine\u2019s tagged values', () => {
    expect(parseKeywords(byId('captain-hook-forceful-duelist').keywords)).toEqual([
      { name: 'Challenger', value: '2' },
    ]);
    expect(parseKeywords(byId('ariel-spectacular-singer').keywords)).toEqual([
      { name: 'Singer', value: '5' },
    ]);
  });

  it('tokens carry the summary the lens renders', () => {
    const board = buildBoard(viewWithObject('aladdin-heroic-outlaw'), catalog, 1);
    const card = board.rows.viewer[0]?.card;
    expect(card?.name).toBe('Aladdin');
    expect(card?.cost).toBe(7);
    expect(card?.keywords).toContainEqual({ name: 'Shift', value: '5' });
    expect(card?.abilityTexts.length).toBeGreaterThan(0);
    expect(card?.abilityTexts[0]).toContain('banishes');
  });

  it('redacted objects render as anonymous ink tokens without a summary', () => {
    const base = viewWithObject('aladdin-heroic-outlaw');
    const view: GameView = {
      ...base,
      instances: {
        100: { ...base.instances[100], definition_id: null } as CardInstanceView,
      },
    };
    const board = buildBoard(view, catalog, 1);
    expect(board.rows.viewer[0]?.card).toBeNull();
    expect(board.rows.viewer[0]?.name).toBe('Unknown card');
  });
});

describe('modifier chips (5.3)', () => {
  it('table: buff, debuff, cost reduction, granted permission', () => {
    const cases: Array<{
      readonly name: string;
      readonly modifier: GameView['modifiers'][number];
      readonly label: string;
      readonly amount: number;
    }> = [
      {
        name: 'buff',
        modifier: { target: 50, characteristic: 'Strength', operation: 'Add', amount: 2 },
        label: '+2',
        amount: 2,
      },
      {
        name: 'debuff',
        modifier: { target: 50, characteristic: 'Willpower', operation: 'Subtract', amount: 1 },
        label: '\u22121',
        amount: 1,
      },
      {
        name: 'cost reduction',
        modifier: { target: 50, characteristic: 'Cost', operation: 'Subtract', amount: 2 },
        label: '\u22122',
        amount: 2,
      },
      {
        name: 'granted permission',
        modifier: { target: 50, characteristic: 'CanChallenge', operation: 'Set', amount: 1 },
        label: 'Set 1',
        amount: 1,
      },
    ];
    for (const { name, modifier, label, amount } of cases) {
      const board = buildBoard(viewWithObject('aladdin-heroic-outlaw', [modifier]), catalog, 1);
      const chip = board.rows.viewer[0]?.chips[0];
      expect(chip, name).toBeDefined();
      expect(chip?.label, name).toBe(label);
      expect(chip?.amount, name).toBe(amount);
      expect(board.rows.viewer[0]?.chipsUnknown, name).toBe(false);
    }
  });

  it('continuous modifiers (redacted amounts) raise the printed-values marker', () => {
    const board = buildBoard(
      viewWithObject('aladdin-heroic-outlaw', [
        { target: 50, characteristic: 'Strength', operation: 'Add', amount: null },
      ]),
      catalog,
      1,
    );
    expect(board.rows.viewer[0]?.chips[0]?.label).toBe('?');
    expect(board.rows.viewer[0]?.chips[0]?.amount).toBeNull();
    expect(board.rows.viewer[0]?.chipsUnknown).toBe(true);
  });

  it('printed keywords are never marked granted by the view model', () => {
    const board = buildBoard(viewWithObject('aladdin-heroic-outlaw'), catalog, 1);
    for (const badge of board.rows.viewer[0]?.card?.keywords ?? []) {
      expect(badge.granted).toBeUndefined();
    }
  });
});
