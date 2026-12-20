/**
 * Typed shapes of the engine's wasm payloads (see lorcana-core
 * `state::events`): the per-seat `GameView` and the card definitions.
 * Field names mirror the serialized Rust types exactly.
 */

/** One of the six ink colors, as serialized by the engine. */
export type Ink = 'Amber' | 'Amethyst' | 'Emerald' | 'Ruby' | 'Sapphire' | 'Steel';

export type Zone = 'Deck' | 'Hand' | 'Inkwell' | 'Discard' | 'Play' | 'Bag';

export type Visibility =
  | 'FaceUp'
  | 'FaceDown'
  | 'Revealed'
  | { PrivatelyKnown: number };

export type CardKind =
  | 'Item'
  | {
      readonly Character: {
        readonly version: string;
        readonly strength: number;
        readonly willpower: number;
        readonly lore: number;
      };
    }
  | { readonly Action: { readonly song: boolean } }
  | { readonly Location: Record<string, never> };

/** One catalog definition (the exported `Vec<CardDefinition>` payload). */
export interface CardDefinition {
  readonly id: string;
  readonly name: { readonly name: string; readonly also_named: readonly string[] };
  readonly inks: readonly Ink[];
  readonly cost: number;
  readonly inkable: boolean;
  readonly kind: CardKind;
  readonly classifications: readonly string[];
  readonly text?: readonly string[];
  readonly keywords?: readonly unknown[];
  readonly abilities?: readonly unknown[];
  /** Declared play variants; kind is 'Sing'/'Shift'/… or a tagged object. */
  readonly play_options?: ReadonlyArray<{ readonly kind: unknown }>;
}

/** Where a card sits, and whose copy of the zone it occupies. */
export interface ZoneLocation {
  readonly zone: Zone;
  readonly owner: number;
}

/** The per-card slice of the seat view. */
export interface CardInstanceView {
  readonly owner: number;
  readonly controller: number;
  readonly location: ZoneLocation | null;
  /** The definition, redacted (null) when the face is hidden from the viewer. */
  readonly definition_id: string | null;
  readonly visibility: Visibility;
  /** Inkwell cards only: public exertion status (CR 7.5.4). */
  readonly exerted?: boolean;
}

/** The in-play slice of the seat view, with effective characteristics. */
export interface ObjectView {
  readonly controller: number;
  readonly ready: boolean;
  readonly drying: boolean;
  readonly damage: number;
  readonly top_instance: number | null;
  readonly depth: number;
  readonly effective_strength?: number;
  readonly effective_willpower?: number;
  readonly effective_lore?: number;
  readonly effective_cost?: number;
  readonly printed_keywords?: readonly unknown[];
  readonly granted_keywords?: readonly unknown[];
}

/** One active modifier whose target is visible to the viewer. */
export interface ModifierView {
  readonly target: number;
  readonly characteristic: string;
  readonly operation: string;
  /** Resolved amount, when the modifier is not continuous (those are redacted). */
  readonly amount: number | null;
}

/** The full redacted view the engine renders from (design D6). */
export interface GameView {
  readonly players: { readonly players: readonly number[]; readonly active: number };
  readonly turn: { readonly active_player: number; readonly number: number; readonly phase: string };
  readonly lore: Readonly<Record<string, number>>;
  readonly instances: Readonly<Record<string, CardInstanceView>>;
  readonly objects: Readonly<Record<string, ObjectView>>;
  readonly modifiers: readonly ModifierView[];
}

/** Index over the catalog for definition lookups. */
export interface Catalog {
  readonly definition: (id: string) => CardDefinition | undefined;
}

export function indexCatalog(definitions: readonly CardDefinition[]): Catalog {
  const byId = new Map(definitions.map((definition) => [definition.id, definition]));
  return { definition: (id) => byId.get(id) };
}
