import type { CardInstanceView, Zone } from './types';

/**
 * The mechanical visibility mapping (design D6): what the renderer may
 * show for one card instance, derived strictly from `definition_id`
 * presence — never from client-side bookkeeping (visibility-rules spec).
 */

/** How one card may be drawn. */
export type RenderKind =
  /** The card's face: definition data is rendered. */
  | 'face'
  /** An anonymous token/ink drop: present, but no definition data. */
  | 'anonymous'
  /** A back with a count only — the card is not rendered individually. */
  | 'count-only';

export function renderKind(
  zone: Zone,
  instance: CardInstanceView,
  viewer: number,
): RenderKind {
  switch (zone) {
    case 'Deck':
      // CR 7.2.2: the deck is count-only for every seat — including the
      // owner — even if the view leaks deck faces (design D6 ignores them).
      return 'count-only';
    case 'Hand':
      // CR 7.3.2: only the owning seat sees hand faces.
      if (instance.owner !== viewer) return 'count-only';
      return instance.definition_id === null ? 'anonymous' : 'face';
    case 'Inkwell':
      // CR 7.5.4: status is public, identities follow the knowledge tiers
      // (CR 4.2.1.1 / 4.2.3.2 / 7.5.6) — a face only where the view
      // carries the definition, never peekable.
      return instance.definition_id === null ? 'anonymous' : 'face';
    case 'Discard':
    case 'Play':
    case 'Bag':
      // Public zones (CR 7.6.2 / 7.1.2.1): faces for everyone; unknown
      // cards render as anonymous tokens (CR 7.4.2.1 / 7.5.4 note).
      return instance.definition_id === null ? 'anonymous' : 'face';
  }
}
