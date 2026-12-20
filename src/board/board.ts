import { renderKind } from './visibility';
import type { CardDefinition, CardInstanceView, GameView, ModifierView, ObjectView } from './types';
import type { Catalog } from './types';

/**
 * The pure view-model (design D3): `(seatView, catalog, viewer, extras) =>
 * BoardViewModel`. Browser-free and serializable — the DOM renderer
 * (render.ts) diff-applies this, and the unit tests run it in node.
 */

/** One keyword badge: name + optional value (Challenger 2), printed or granted. */
export interface KeywordBadge {
  readonly name: string;
  readonly value?: string;
  /** Granted (temporary) keywords are visually distinct from printed ones. */
  readonly granted?: boolean;
}

/** A compact, serializable card summary for tokens and the lens. */
export interface CardSummary {
  readonly definitionId: string;
  readonly name: string;
  readonly kind: string;
  readonly cost: number;
  readonly inks: readonly string[];
  readonly stats: { strength?: number; willpower?: number; lore?: number };
  readonly keywords: readonly KeywordBadge[];
  readonly abilityTexts: readonly string[];
  /** Declared play-option kinds, by option index (Play/Sing/Shift/…). */
  readonly optionKinds: readonly string[];
}

/** One signed modifier chip next to an affected value (5.3). */
export interface ModifierChip {
  readonly characteristic: string;
  readonly label: string;
  /** Null when the modifier is continuous (amount redacted by the view). */
  readonly amount: number | null;
}

/** One board token: a compact representation of an in-play object. */
export interface Token {
  readonly objectId: number;
  readonly controller: number;
  /** The instance the stack currently shows (animation targeting). */
  readonly topInstanceId: number | null;
  readonly definitionId: string | null;
  readonly name: string;
  /** 'character' | 'action' | 'item' | 'location' | 'unknown'. */
  readonly kind: string;
  /** Printed stats from the definition (effective-value chips land in 5.3). */
  readonly stats: { strength?: number; willpower?: number; lore?: number };
  readonly damage: number;
  readonly ready: boolean;
  readonly drying: boolean;
  readonly stackDepth: number;
  /** The card summary for the hover lens; null for unknown (redacted) cards. */
  readonly card: CardSummary | null;
  /** Raw modifier views targeting this object (chip formatting is 5.3). */
  readonly modifiers: readonly ModifierView[];
  /** Signed chips from the modifier views (5.3). */
  readonly chips: readonly ModifierChip[];
  /** True when a modifier's amount is redacted (continuous) — the token
   * shows a "printed values only" marker instead of guessed totals. */
  readonly chipsUnknown: boolean;
}

/** One droplet of the inkwell meter. */
export interface InkDrop {
  /** Known identity per the knowledge tiers, or anonymous. */
  readonly definitionId: string | null;
  /** Public exertion status (CR 7.5.4); null when the facade predates it. */
  readonly exerted: boolean | null;
}

export interface Meter {
  readonly total: number;
  readonly drops: readonly InkDrop[];
}

/** A hand card rendered as a full frame (viewer's hand only). */
export interface HandCard {
  readonly instanceId: number;
  readonly definition: CardDefinition;
  readonly summary: CardSummary;
}

export interface PlayerPanel {
  readonly id: number;
  readonly label: string;
  readonly lore: number;
  readonly deckCount: number;
  readonly handCount: number;
  readonly discardCount: number;
  /** Discard faces, oldest first (public zone, CR 7.6.2). */
  readonly discard: readonly string[];
  readonly inkwell: Meter;
  readonly isViewer: boolean;
  readonly isActive: boolean;
}

/** A pending-effect chip on the resolution strip (bag, CR 7.1.2.1). */
export interface StripChip {
  readonly effectId: string;
  readonly sourceDefinitionId: string | null;
}

export interface HistoryEntry {
  readonly seq: number;
  readonly kind: string;
  readonly text: string;
}

export interface BoardViewModel {
  readonly viewer: number;
  readonly turn: { readonly number: number; readonly phase: string; readonly activePlayer: number };
  /** Panels ordered for the D5 layout: opponent first, viewer last. */
  readonly players: readonly PlayerPanel[];
  /** Board rows for the D5 layout: opponent row first, viewer row last. */
  readonly rows: Readonly<{ opponent: readonly Token[]; viewer: readonly Token[] }>;
  readonly hand: readonly HandCard[];
  readonly opponentHandCount: number;
  readonly strip: readonly StripChip[];
  readonly history: readonly HistoryEntry[];
}

export interface BoardExtras {
  /** Labels per player id (defaults to `Seat N`). */
  readonly labels?: Readonly<Record<number, string>>;
  /** Pending-choice views for the strip; the facade addition provides these. */
  readonly bag?: readonly StripChipInput[];
  /** Change-feed events for the history panel. */
  readonly events?: readonly HistoryInput[];
}

/** Provisional shape of one bag entry until the pending-choice facade lands. */
export interface StripChipInput {
  readonly effectId: string;
  readonly sourceDefinitionId?: string | null;
}

export interface HistoryInput {
  readonly seq: number;
  readonly kind: string;
  /** Already-renderable summary text for the entry. */
  readonly text: string;
}

const kindOf = (definition: CardDefinition | undefined): string => {
  if (definition === undefined) return 'unknown';
  if (typeof definition.kind === 'string') return definition.kind.toLowerCase();
  const key = Object.keys(definition.kind)[0];
  return key === undefined ? 'unknown' : key.toLowerCase();
};

const printedStats = (definition: CardDefinition | undefined): Token['stats'] => {
  const kind = definition?.kind;
  if (typeof kind === 'object' && kind !== null && 'Character' in kind) {
    return {
      strength: kind.Character.strength,
      willpower: kind.Character.willpower,
      lore: kind.Character.lore,
    };
  }
  return {};
};

/** Parses the engine's tagged keyword values into display badges. */
export function parseKeywords(keywords: CardDefinition['keywords']): KeywordBadge[] {
  const badges: KeywordBadge[] = [];
  for (const keyword of keywords ?? []) {
    if (typeof keyword === 'string') {
      badges.push({ name: keyword });
      continue;
    }
    for (const [name, value] of Object.entries(keyword as Record<string, unknown>)) {
      let label: string | undefined;
      if (typeof value === 'number') {
        label = String(value);
      } else if (value !== null && typeof value === 'object') {
        const record = value as { cost?: unknown; amount?: { Fixed?: number } };
        if (record.amount !== undefined && typeof record.amount === 'object') {
          const fixed = (record.amount as { Fixed?: number }).Fixed;
          if (fixed !== undefined) label = String(fixed);
        }
        if (label === undefined && record.cost !== undefined) {
          const fixed = (record.cost as { Ink?: { Fixed?: number } }).Ink?.Fixed;
          if (fixed !== undefined) label = String(fixed);
        }
      }
      badges.push(label === undefined ? { name } : { name, value: label });
    }
  }
  return badges;
}

const abilityTexts = (definition: CardDefinition): string[] =>
  (definition.abilities ?? [])
    .map((ability) => {
      const variant = Object.values(ability as Record<string, { text?: unknown }>)[0];
      const text = (variant as { text?: unknown } | undefined)?.text;
      return typeof text === 'string' ? text : '';
    })
    .filter((text) => text.length > 0);

const buildSummary = (
  definitionId: string,
  definition: CardDefinition | undefined,
): CardSummary => {
  if (definition === undefined) {
    return {
      definitionId,
      name: 'Unknown card',
      kind: 'unknown',
      cost: 0,
      inks: [],
      stats: {},
      keywords: [],
      abilityTexts: [],
      optionKinds: [],
    };
  }
  return {
    definitionId,
    name: definition.name.name,
    kind: kindOf(definition),
    cost: definition.cost,
    inks: definition.inks,
    stats: printedStats(definition),
    keywords: parseKeywords(definition.keywords),
    abilityTexts: abilityTexts(definition),
    optionKinds: (definition.play_options ?? []).map((option) => {
      const kind = (option as { kind: unknown }).kind;
      return typeof kind === 'string' ? kind : Object.keys(kind as object)[0] ?? 'Play';
    }),
  };
};

/** Formats one modifier view into a signed chip label. */
const chipLabel = (operation: string, amount: number | null): string => {
  if (amount === null) return '?';
  switch (operation) {
    case 'Add':
      return `+${amount}`;
    case 'Subtract':
      return `\u2212${amount}`;
    default:
      return `${operation} ${amount}`;
  }
};

const buildChips = (modifiers: readonly ModifierView[]): {
  chips: ModifierChip[];
  unknown: boolean;
} => {
  const chips = modifiers.map((modifier) => ({
    characteristic: modifier.characteristic,
    label: chipLabel(modifier.operation, modifier.amount),
    amount: modifier.amount,
  }));
  return { chips, unknown: modifiers.some((modifier) => modifier.amount === null) };
};

const buildToken = (
  objectId: number,
  object: ObjectView,
  view: GameView,
  catalog: Catalog,
): Token => {
  const top = object.top_instance === null ? undefined : view.instances[String(object.top_instance)];
  const definitionId = top?.definition_id ?? null;
  const definition = definitionId === null ? undefined : catalog.definition(definitionId);
  const printed = printedStats(definition);
  const { chips, unknown } = buildChips(
    view.modifiers.filter((modifier) => modifier.target === objectId),
  );
  return {
    objectId,
    controller: object.controller,
    topInstanceId: object.top_instance,
    definitionId,
    name: definition === undefined ? 'Unknown card' : definition.name.name,
    kind: kindOf(definition),
    // Effective values (the facade addition); printed values as fallback.
    stats: {
      strength: object.effective_strength ?? printed.strength,
      willpower: object.effective_willpower ?? printed.willpower,
      lore: object.effective_lore ?? printed.lore,
    },
    damage: object.damage,
    ready: object.ready,
    drying: object.drying,
    stackDepth: object.depth,
    card: definitionId === null ? null : buildSummary(definitionId, definition),
    modifiers: view.modifiers.filter((modifier) => modifier.target === objectId),
    chips,
    chipsUnknown: unknown,
  };
};

/**
 * The mutual challenge outcome from printed stats (6.3 preview): each
 * participant takes the other's strength as damage and is banished when
 * that damage meets or exceeds its willpower (CR 4.6). Effective values
 * land with the effective-characteristics facade addition; until then the
 * preview is computed from printed values.
 */
export interface ChallengePreview {
  readonly defenderDamage: number;
  readonly challengerDamage: number;
  readonly defenderBanished: boolean;
  readonly challengerBanished: boolean;
}

export function challengePreview(challenger: Token, defender: Token): ChallengePreview {
  const attackerDamage = (strength: number | undefined): number => strength ?? 0;
  const defenderDamage = attackerDamage(challenger.stats.strength);
  const challengerDamage = attackerDamage(defender.stats.strength);
  return {
    defenderDamage,
    challengerDamage,
    defenderBanished: defenderDamage >= (defender.stats.willpower ?? 0),
    challengerBanished: challengerDamage >= (challenger.stats.willpower ?? 0),
  };
}

const zoneCards = (
  player: number,
  zone: string,
  view: GameView,
): Array<[number, CardInstanceView]> => {
  const cards: Array<[number, CardInstanceView]> = [];
  for (const [id, instance] of Object.entries(view.instances)) {
    if (instance.location?.zone === zone && instance.location.owner === player) {
      cards.push([Number(id), instance]);
    }
  }
  cards.sort(([left], [right]) => left - right);
  return cards;
};

/**
 * Builds the board view-model from one seat's view. The deck is
 * count-only for every seat (design D6): deck instances never reach the
 * model even when the view carries their faces, and the opponent's hand
 * never carries definition data.
 */
export function buildBoard(
  view: GameView,
  catalog: Catalog,
  viewer: number,
  extras: BoardExtras = {},
): BoardViewModel {
  const playerIds = [...view.players.players].sort((a, b) => a - b);
  const opponent = playerIds.find((player) => player !== viewer);

  const panels: PlayerPanel[] = playerIds.map((player) => {
    const discard = zoneCards(player, 'Discard', view)
      .filter(([, instance]) => instance.definition_id !== null)
      .map(([, instance]) => instance.definition_id as string);
    return {
      id: player,
      label: extras.labels?.[player] ?? `Seat ${player}`,
      lore: view.lore[String(player)] ?? 0,
      deckCount: zoneCards(player, 'Deck', view).length,
      handCount: zoneCards(player, 'Hand', view).length,
      discardCount: discard.length,
      discard,
      inkwell: buildMeter(player, view),
      isViewer: player === viewer,
      isActive: view.turn.active_player === player,
    };
  });

  const tokensByController = new Map<number, Token[]>();
  for (const [id, object] of Object.entries(view.objects)) {
    const token = buildToken(Number(id), object, view, catalog);
    const row = tokensByController.get(token.controller) ?? [];
    row.push(token);
    tokensByController.set(token.controller, row);
  }

  const hand: HandCard[] = [];
  let opponentHandCount = 0;
  for (const [instanceId, instance] of Object.entries(view.instances)) {
    if (instance.location?.zone !== 'Hand') continue;
    // The mapping decides; the model only carries faces the viewer owns.
    if (instance.owner === viewer && renderKind('Hand', instance, viewer) === 'face') {
      const definition = instance.definition_id === null ? undefined : catalog.definition(instance.definition_id);
      if (definition !== undefined) {
        hand.push({
          instanceId: Number(instanceId),
          definition,
          summary: buildSummary(definition.id, definition),
        });
      }
    } else if (instance.owner !== viewer) {
      opponentHandCount += 1;
    }
  }
  hand.sort((left, right) => left.instanceId - right.instanceId);

  return {
    viewer,
    turn: {
      number: view.turn.number,
      phase: view.turn.phase,
      activePlayer: view.turn.active_player,
    },
    players: panels,
    rows: {
      opponent: tokensByController.get(opponent ?? -1) ?? [],
      viewer: tokensByController.get(viewer) ?? [],
    },
    hand,
    opponentHandCount,
    strip: (extras.bag ?? []).map((chip) => ({
      effectId: chip.effectId,
      sourceDefinitionId: chip.sourceDefinitionId ?? null,
    })),
    history: (extras.events ?? []).map((event) => ({
      seq: event.seq,
      kind: event.kind,
      text: event.text,
    })),
  };
}

function buildMeter(player: number, view: GameView): Meter {
  const drops: InkDrop[] = zoneCards(player, 'Inkwell', view).map(([, instance]) => ({
    // Identities per the knowledge tiers: a face only where the view
    // carries the definition (renderKind gates this upstream).
    definitionId: instance.definition_id,
    // Public exertion status (CR 7.5.4) from the facade addition.
    exerted: instance.exerted ?? null,
  }));
  return { total: drops.length, drops };
}
