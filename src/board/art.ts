/**
 * The convention-based asset loader (design D4): art lives at
 * `art/cards/<slug>.webp`, `art/frames/<ink>.svg`, `art/icons/<keyword>.svg`
 * under the public root. A missing file is the fallback, never an error —
 * the renderer applies its procedural frame + name instead, and unknown
 * (redacted) cards render as anonymous ink tokens with no art at all.
 */

/** Probes whether an asset URL exists. Injectable for node tests. */
export type ArtProbe = (url: string) => Promise<boolean>;

/** Browser probe: a HEAD request; network or 404 failures mean "no art". */
export const fetchProbe: ArtProbe = async (url) => {
  try {
    return (await fetch(url, { method: 'HEAD' })).ok;
  } catch {
    return false;
  }
};

export interface ArtResolver {
  /** Per-card art, or null when the card falls back to frame + name. */
  card(slug: string): Promise<string | null>;
  /** Per-ink frame art, or null for the procedural CSS frame. */
  frame(ink: string): Promise<string | null>;
  /** Keyword icon, or null for the text badge. */
  icon(keyword: string): Promise<string | null>;
}

export function createArtResolver(
  base = 'art/',
  probe: ArtProbe = fetchProbe,
  /** Appended to every asset URL (the cache-busting version query). */
  suffix = '',
): ArtResolver {
  return {
    async card(slug) {
      const url = `${base}cards/${slug}.webp${suffix}`;
      return (await probe(url)) ? url : null;
    },
    async frame(ink) {
      const url = `${base}frames/${ink.toLowerCase()}.svg${suffix}`;
      return (await probe(url)) ? url : null;
    },
    async icon(keyword) {
      const url = `${base}icons/${keyword.toLowerCase()}.svg${suffix}`;
      return (await probe(url)) ? url : null;
    },
  };
}
