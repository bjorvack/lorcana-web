import type { CardInstanceView, GameView } from './types';

/**
 * The affordance layer (player-interaction spec): every offered
 * interaction is derived from the engine's enumeration — the UI never
 * decides legality. Each affordance carries the exact enumerated action
 * object it submits.
 */

/** One legal action exactly as the engine enumerated it. */
export type EnumeratedAction = Record<string, unknown>;

const kindOf = (action: EnumeratedAction): string => {
  const record = action as {
    Command?: Record<string, unknown>;
    Mulligan?: unknown;
    Choice?: unknown;
  };
  if (record.Command !== undefined) return Object.keys(record.Command)[0] ?? '';
  if (record.Mulligan !== undefined) return 'Mulligan';
  if (record.Choice !== undefined) return 'Choice';
  return 'Unknown';
};

const commandPayload = (action: EnumeratedAction): Record<string, unknown> => {
  const record = action as { Command?: Record<string, unknown> };
  const command = record.Command;
  if (command === undefined) return {};
  const key = Object.keys(command)[0];
  return key === undefined ? {} : ((command[key] ?? {}) as Record<string, unknown>);
};

export interface PlayAffordance {
  readonly kind: 'play';
  readonly action: EnumeratedAction;
  /** The hand card instance the play puts into play. */
  readonly instanceId: number;
  /** The declared play option index, when the action declares one. */
  readonly option: number | null;
  /** Whether this variant is a shift play onto a target. */
  readonly shiftTarget: number | null;
}

export interface ObjectAffordance {
  readonly kind: 'quest' | 'ability';
  readonly action: EnumeratedAction;
  readonly objectId: number;
}

export interface ChallengeAffordance {
  readonly kind: 'challenge';
  readonly action: EnumeratedAction;
  readonly challenger: number;
  readonly defender: number;
}

export type Affordance =
  | { readonly kind: 'ink'; readonly action: EnumeratedAction; readonly instanceId: number }
  | PlayAffordance
  | ObjectAffordance
  | ChallengeAffordance
  | { readonly kind: 'end-turn'; readonly action: EnumeratedAction };

export interface AffordanceLayer {
  readonly seat: number;
  /** Per hand-card instance: ink and/or play affordances. */
  readonly handActions: Readonly<Map<number, Affordance[]>>;
  /** Per board object: quest/ability/challenge affordances. */
  readonly objectActions: Readonly<Map<number, Affordance[]>>;
  readonly canEndTurn: boolean;
  /** The exact EndTurn action, when the seat may end the turn. */
  readonly endTurnAction?: EnumeratedAction;
}

/**
 * Maps the enumeration plus the seat view onto affordances. Actions that
 * the engine did not enumerate never appear (player-interaction spec):
 * a Reckless character gets no quest affordance because the engine did
 * not enumerate one, and a second ink gets none for the same reason.
 */
export function buildAffordances(
  actions: readonly EnumeratedAction[],
  view: GameView,
  seat: number,
): AffordanceLayer {
  const handActions = new Map<number, Affordance[]>();
  const objectActions = new Map<number, Affordance[]>();
  let canEndTurn = false;
  let endTurnAction: EnumeratedAction | undefined;

  const pushHand = (instanceId: number, affordance: Affordance): void => {
    const list = handActions.get(instanceId) ?? [];
    list.push(affordance);
    handActions.set(instanceId, list);
  };
  const pushObject = (objectId: number, affordance: Affordance): void => {
    const list = objectActions.get(objectId) ?? [];
    list.push(affordance);
    objectActions.set(objectId, list);
  };

  for (const action of actions) {
    const kind = kindOf(action);
    const payload = commandPayload(action);
    switch (kind) {
      case 'Ink': {
        const card = payload.card as number | undefined;
        if (card !== undefined) pushHand(card, { kind: 'ink', action, instanceId: card });
        break;
      }
      case 'PlayCard': {
        const card = payload.card as number | undefined;
        if (card === undefined) break;
        pushHand(card, {
          kind: 'play',
          action,
          instanceId: card,
          option: (payload.option as number | null | undefined) ?? null,
          shiftTarget: (payload.shift_target as number | null | undefined) ?? null,
        });
        break;
      }
      case 'Quest': {
        const object = payload.object as number | undefined;
        if (object !== undefined) {
          pushObject(object, { kind: 'quest', action, objectId: object });
        }
        break;
      }
      case 'ActivateAbility': {
        const object = payload.object as number | undefined;
        if (object !== undefined) {
          pushObject(object, { kind: 'ability', action, objectId: object });
        }
        break;
      }
      case 'Challenge': {
        const challenger = payload.challenger as number | undefined;
        const defender = payload.defender as number | undefined;
        if (challenger !== undefined && defender !== undefined) {
          pushObject(challenger, { kind: 'challenge', action, challenger, defender });
          // The defender is a selectable target for this challenge.
          const targets = (objectActions.get(defender) ?? []).filter(
            (existing) => existing.kind !== 'challenge',
          );
          objectActions.set(defender, targets);
        }
        break;
      }
      case 'EndTurn': {
        if (payload.player === seat) {
          canEndTurn = true;
          endTurnAction = action;
        }
        break;
      }
      default:
        break;
    }
  }

  void view;
  return { seat, handActions, objectActions, canEndTurn, endTurnAction };
}

/** The hand instance ids owned by the awaiting seat (for affordance keys). */
export const handInstanceIds = (view: GameView, seat: number): number[] =>
  Object.entries(view.instances)
    .filter(([, instance]: [string, CardInstanceView]) =>
      instance.location?.zone === 'Hand' && instance.owner === seat,
    )
    .map(([id]) => Number(id));
