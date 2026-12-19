import type { GameView } from './types';
import type { Catalog } from './types';
import type { EnumeratedAction } from './affordances';

/**
 * The resolution choice panel model (player-interaction spec): the
 * pending decision's candidates come from the enumeration alone — the
 * panel renders exactly what the engine offered and every candidate
 * carries its exact enumerated action. Enrichment (request type, chooser,
 * source context) lands with the pending-choice facade addition.
 */

const answerOf = (action: EnumeratedAction): { kind: string; value: unknown } => {
  const choice = (action as { Choice?: Record<string, unknown> }).Choice;
  if (choice === undefined) return { kind: 'Unknown', value: undefined };
  const key = Object.keys(choice)[0] ?? 'Unknown';
  return { kind: key, value: choice[key] };
};

export interface ChoiceOption {
  /** The candidate's display label (resolved via the view/catalog). */
  readonly label: string;
  /** The exact enumerated action this option submits. */
  readonly action: EnumeratedAction;
}

export type ChoicePanel =
  | { readonly kind: 'optional'; readonly options: readonly ChoiceOption[] }
  | { readonly kind: 'mode'; readonly options: readonly ChoiceOption[] }
  | { readonly kind: 'modes'; readonly options: readonly ChoiceOption[] }
  | { readonly kind: 'cards'; readonly options: readonly ChoiceOption[] }
  | { readonly kind: 'players'; readonly options: readonly ChoiceOption[] }
  | { readonly kind: 'name'; readonly options: readonly ChoiceOption[] }
  | { readonly kind: 'cost-branch'; readonly options: readonly ChoiceOption[] }
  | { readonly kind: 'bag-ability'; readonly options: readonly ChoiceOption[] }
  | {
      readonly kind: 'ordering';
      /** The distinct cards to arrange (bottom-to-top submission). */
      readonly cards: readonly number[];
      /** Display labels aligned with `cards`. */
      readonly labels: readonly string[];
      readonly options: readonly ChoiceOption[];
    }
  | { readonly kind: 'replacement'; readonly options: readonly ChoiceOption[] };

/** Resolves one card instance id to a display label via the view. */
const cardLabel = (view: GameView, catalog: Catalog, instanceId: number): string => {
  const instance = view.instances[String(instanceId)];
  const definitionId = instance?.definition_id;
  if (definitionId === null || definitionId === undefined) return `Card #${instanceId}`;
  return catalog.definition(definitionId)?.name.name ?? definitionId;
};

/**
 * Builds the panel model from the enumerated Choice actions. Mixed kinds
 * cannot occur (one pending decision has one type); the first kind wins
 * and non-matching actions are ignored.
 */
export function buildChoicePanel(
  actions: readonly EnumeratedAction[],
  view: GameView,
  catalog: Catalog,
): ChoicePanel | null {
  const choiceActions = actions.filter(
    (action) => (action as { Choice?: unknown }).Choice !== undefined,
  );
  if (choiceActions.length === 0) return null;

  const first = answerOf(choiceActions[0] as EnumeratedAction);
  const label = (value: unknown): string => {
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map((entry) => String(entry)).join(', ');
    return JSON.stringify(value ?? null);
  };

  const asOptions = (choiceActions: readonly EnumeratedAction[], describe: (value: unknown) => string): ChoiceOption[] =>
    choiceActions.map((action) => ({
      label: describe(answerOf(action).value),
      action,
    }));

  switch (first.kind) {
    case 'Optional': {
      const options = asOptions(choiceActions, (value) =>
        JSON.stringify(value ?? {}).includes('Accepted') ? 'Accept' : 'Decline',
      );
      return { kind: 'optional', options };
    }
    case 'Mode':
      return { kind: 'mode', options: asOptions(choiceActions, (value) => `Mode ${label(value)}`) };
    case 'Modes':
      return { kind: 'modes', options: asOptions(choiceActions, (value) => `Modes ${label(value)}`) };
    case 'Cards':
      return {
        kind: 'cards',
        options: asOptions(choiceActions, (value) =>
          (value as number[]).map((id) => cardLabel(view, catalog, id)).join(', '),
        ),
      };
    case 'Players':
      return {
        kind: 'players',
        options: asOptions(choiceActions, (value) =>
          (value as number[]).map((id) => `Seat ${id}`).join(', '),
        ),
      };
    case 'Name':
      return { kind: 'name', options: asOptions(choiceActions, (value) => String(value)) };
    case 'CostBranch':
      return {
        kind: 'cost-branch',
        options: asOptions(choiceActions, (value) => `Branch ${label(value)}`),
      };
    case 'BagAbility':
      return {
        kind: 'bag-ability',
        options: asOptions(choiceActions, (value) => `Ability ${label(value)}`),
      };
    case 'Ordering': {
      // All permutations share one card set; the panel arranges it and
      // maps the arrangement back to the matching enumerated permutation
      // (bottom-to-top submission).
      const cards: number[] = (answerOf(choiceActions[0] as EnumeratedAction).value as number[]) ?? [];
      const labels = cards.map((id) => cardLabel(view, catalog, id));
      return { kind: 'ordering', cards, labels, options: asOptions(choiceActions, () => 'order') };
    }
    case 'Replacement':
      return {
        kind: 'replacement',
        options: asOptions(choiceActions, (value) => `Effect ${label(value)}`),
      };
    default:
      return {
        kind: 'replacement',
        options: asOptions(choiceActions, (value) => label(value)),
      };
  }
}

/**
 * Finds the enumerated ordering action whose bottom-to-top arrangement
 * equals the panel's final arrangement — the 1:1 mapping (CR 6.x bag
 * ordering: the last listed card ends on top).
 */
export function orderingActionFor(
  arrangement: readonly number[],
  actions: readonly EnumeratedAction[],
): EnumeratedAction | undefined {
  return actions.find((action) => {
    const ordering = (action as { Choice?: { Ordering?: number[] } }).Choice?.Ordering;
    if (ordering === undefined) return false;
    return (
      ordering.length === arrangement.length &&
      ordering.every((id, index) => id === arrangement[index])
    );
  });
}
