import { describe, expect, it } from 'vitest';
import { renderKind } from '../../src/board/visibility';
import type { CardInstanceView } from '../../src/board/types';

const instance = (over: Partial<CardInstanceView> = {}): CardInstanceView => ({
  owner: 1,
  controller: 1,
  location: { zone: 'Hand', owner: 1 },
  definition_id: 'abu-mischievous-monkey',
  visibility: 'FaceDown',
  ...over,
});

describe('visibility mapping (visibility-rules spec)', () => {
  it('hand: faces for the owner, count-only for everyone else', () => {
    expect(renderKind('Hand', instance(), 1)).toBe('face');
    expect(renderKind('Hand', instance({ owner: 2, controller: 2 }), 1)).toBe('count-only');
  });

  it('hand: a redacted own card renders anonymous, never a guessed face', () => {
    expect(renderKind('Hand', instance({ definition_id: null }), 1)).toBe('anonymous');
  });

  it('deck: count-only for every seat, even when the view leaks owner faces', () => {
    // The current view leaks the owner's deck faces (design D6); the
    // mapping ignores them (CR 7.2.2).
    expect(renderKind('Deck', instance({ location: { zone: 'Deck', owner: 1 } }), 1)).toBe(
      'count-only',
    );
    expect(
      renderKind(
        'Deck',
        instance({ location: { zone: 'Deck', owner: 2 }, owner: 2, controller: 2 }),
        1,
      ),
    ).toBe('count-only');
  });

  it('inkwell: identities per the knowledge tiers, anonymous otherwise', () => {
    // Public knowledge (CR 4.2.1.1) or owner-known (CR 4.2.3.2) arrives as
    // a definition; unknown (CR 7.5.6) arrives redacted.
    expect(renderKind('Inkwell', instance({ location: { zone: 'Inkwell', owner: 1 } }), 1)).toBe(
      'face',
    );
    expect(
      renderKind(
        'Inkwell',
        instance({ location: { zone: 'Inkwell', owner: 1 }, definition_id: null }),
        1,
      ),
    ).toBe('anonymous');
    expect(
      renderKind(
        'Inkwell',
        instance({ location: { zone: 'Inkwell', owner: 2 }, definition_id: null }),
        1,
      ),
    ).toBe('anonymous');
  });

  it('discard and play: public faces, anonymous when unknown', () => {
    for (const zone of ['Discard', 'Play', 'Bag'] as const) {
      expect(renderKind(zone, instance({ location: { zone, owner: 1 } }), 2)).toBe('face');
      expect(
        renderKind(zone, instance({ location: { zone, owner: 1 }, definition_id: null }), 2),
      ).toBe('anonymous');
    }
  });
});
