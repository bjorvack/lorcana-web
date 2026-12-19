import type { SeatSpec } from './engine/session';

/** A bundled decklist: identity, format, declared inks, card counts. */
export interface Decklist {
  readonly name: string;
  readonly format: string;
  readonly inks: readonly string[];
  readonly cards: ReadonlyArray<{ readonly id: string; readonly count: number }>;
}

/** The bundled decklists, in listing order. */
export const BUNDLED_DECKS = [
  'decks/ruby-steel-frontline.json',
  'decks/steel-ruby-vanguard.json',
  'decks/amber-ruby-melody.json',
] as const;

/** Parses one decklist JSON payload. */
export function parseDecklist(json: string): Decklist {
  const deck = JSON.parse(json) as Decklist;
  if (typeof deck.name !== 'string' || !Array.isArray(deck.cards)) {
    throw new Error('not a decklist: expected name and cards');
  }
  return deck;
}

/** Expands a decklist to the engine's seat payload (ids repeated per count). */
export function seatFrom(decklist: Decklist, player: number): SeatSpec {
  const deck = decklist.cards.flatMap((card) =>
    Array.from({ length: card.count }, () => card.id),
  );
  return { player, deck, inks: decklist.inks };
}
