import { describe, expect, it } from 'vitest';
import { buildChoicePanel, orderingActionFor } from '../../src/board/choices';
import { indexCatalog, type GameView } from '../../src/board/types';
import { TINY_CATALOG } from '../engine/fixtures';

const catalog = indexCatalog(TINY_CATALOG as never);

const emptyView = (): GameView => ({
  players: { players: [1, 2], active: 0 },
  turn: { active_player: 1, number: 1, phase: 'Main' },
  lore: { 1: 0, 2: 0 },
  instances: {
    20: {
      owner: 1,
      controller: 1,
      location: { zone: 'Hand', owner: 1 },
      definition_id: 'abu-mischievous-monkey',
      visibility: 'FaceDown',
    },
    21: {
      owner: 1,
      controller: 1,
      location: { zone: 'Hand', owner: 1 },
      definition_id: 'aladdin-cornered-swordsman',
      visibility: 'FaceDown',
    },
  },
  objects: {},
  modifiers: [],
});

describe('choice panel mapping (6.4): panel output ↔ enumerated action 1:1', () => {
  it('optional: accept/decline candidates', () => {
    const actions = [
      { Choice: { Optional: 'Accepted' } },
      { Choice: { Optional: 'Declined' } },
    ];
    const panel = buildChoicePanel(actions, emptyView(), catalog);
    expect(panel?.kind).toBe('optional');
    expect(panel?.options.map((option) => option.label)).toEqual(['Accept', 'Decline']);
    for (const [index, option] of (panel?.options ?? []).entries()) {
      expect(option.action).toBe(actions[index]);
    }
  });

  it('mode and cost branch: one candidate per index', () => {
    const modes = buildChoicePanel(
      [{ Choice: { Mode: 0 } }, { Choice: { Mode: 1 } }, { Choice: { Mode: 2 } }],
      emptyView(),
      catalog,
    );
    expect(modes?.kind).toBe('mode');
    expect(modes?.options.map((option) => option.label)).toEqual(['Mode 0', 'Mode 1', 'Mode 2']);
    const branches = buildChoicePanel(
      [{ Choice: { CostBranch: 0 } }, { Choice: { CostBranch: 1 } }],
      emptyView(),
      catalog,
    );
    expect(branches?.kind).toBe('cost-branch');
    expect(branches?.options.length).toBe(2);
  });

  it('modes subsets: candidates are the enumerated subsets only', () => {
    const actions = [{ Choice: { Modes: [0, 1] } }, { Choice: { Modes: [1, 2] } }];
    const panel = buildChoicePanel(actions, emptyView(), catalog);
    expect(panel?.kind).toBe('modes');
    expect(panel?.options.map((option) => option.label)).toEqual(['Modes 0, 1', 'Modes 1, 2']);
  });

  it('cards: candidates resolve to card names from the view', () => {
    const actions = [
      { Choice: { Cards: [20] } },
      { Choice: { Cards: [21] } },
      { Choice: { Cards: [20, 21] } },
    ];
    const panel = buildChoicePanel(actions, emptyView(), catalog);
    expect(panel?.kind).toBe('cards');
    expect(panel?.options.map((option) => option.label)).toEqual([
      'Abu',
      'Aladdin',
      'Abu, Aladdin',
    ]);
  });

  it('players: candidates render as seats', () => {
    const actions = [{ Choice: { Players: [1] } }, { Choice: { Players: [2] } }];
    const panel = buildChoicePanel(actions, emptyView(), catalog);
    expect(panel?.kind).toBe('players');
    expect(panel?.options.map((option) => option.label)).toEqual(['Seat 1', 'Seat 2']);
  });

  it('name: one candidate per offered name', () => {
    const actions = [{ Choice: { Name: 'Abu' } }, { Choice: { Name: 'Aladdin' } }];
    const panel = buildChoicePanel(actions, emptyView(), catalog);
    expect(panel?.kind).toBe('name');
    expect(panel?.options.map((option) => option.label)).toEqual(['Abu', 'Aladdin']);
  });

  it('bag ability and replacement: one candidate per entry', () => {
    const bag = buildChoicePanel(
      [{ Choice: { BagAbility: 7 } }, { Choice: { BagAbility: 9 } }],
      emptyView(),
      catalog,
    );
    expect(bag?.kind).toBe('bag-ability');
    expect(bag?.options.map((option) => option.label)).toEqual(['Ability 7', 'Ability 9']);
    const replacement = buildChoicePanel([{ Choice: { Replacement: 3 } }], emptyView(), catalog);
    expect(replacement?.kind).toBe('replacement');
  });

  it('ordering: the arrangement maps to exactly one enumerated permutation', () => {
    const permutations = [
      { Choice: { Ordering: [20, 21] } },
      { Choice: { Ordering: [21, 20] } },
    ];
    const panel = buildChoicePanel(permutations, emptyView(), catalog);
    expect(panel?.kind).toBe('ordering');
    if (panel?.kind !== 'ordering') throw new Error('unreachable');
    expect(panel.cards).toEqual([20, 21]);
    // Arranging bottom-to-top [21, 20] maps to exactly that action.
    const match = orderingActionFor([21, 20], permutations);
    expect(match).toBe(permutations[1]);
    expect(orderingActionFor([20, 21], permutations)).toBe(permutations[0]);
  });

  it('no choice actions: no panel', () => {
    expect(buildChoicePanel([], emptyView(), catalog)).toBeNull();
    expect(buildChoicePanel([{ Command: { EndTurn: { player: 1 } } }], emptyView(), catalog)).toBeNull();
  });
});
