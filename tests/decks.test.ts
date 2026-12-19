import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/engine/session';
import { parseDecklist, seatFrom, BUNDLED_DECKS, type Decklist } from '../src/decks';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string): string => readFileSync(`${root}/${path}`, 'utf8');

const CATALOG: unknown[] = JSON.parse(read('public/catalog/set1.json')) as unknown[];
const SNAPSHOT = read('public/formats/infinity.ron');
const DECKS = BUNDLED_DECKS.map((path) => parseDecklist(read(`public/${path}`)));

function firstDeck(): Decklist {
  const deck = DECKS[0];
  if (!deck) throw new Error('no bundled decklists');
  return deck;
}

describe('bundled decklists', () => {
  it('both bundled decks validate against the committed snapshot', async () => {
    const seats = DECKS.map((deck, index) => seatFrom(deck, index + 1));
    await expect(GameSession.validateDecks(seats, CATALOG, SNAPSHOT)).resolves.toBeUndefined();
  });

  it('a copy-limit violation surfaces the engine diagnostics', async () => {
    const deck = firstDeck();
    const card = deck.cards[0];
    if (!card) throw new Error('decklist has no cards');
    const violating: Decklist = {
      ...deck,
      cards: [{ id: card.id, count: card.count + 1 }, ...deck.cards.slice(1)],
    };
    await expect(
      GameSession.validateDecks([seatFrom(violating, 1)], CATALOG, SNAPSHOT),
    ).rejects.toThrow(/copy-limit/);
  });

  it('expands card counts into a per-copy seat payload', () => {
    const deck = firstDeck();
    const seat = seatFrom(deck, 2);
    expect(seat.player).toBe(2);
    expect(seat.deck.length).toBe(deck.cards.reduce((total, card) => total + card.count, 0));
    expect(seat.inks).toEqual(deck.inks);
  });
});
