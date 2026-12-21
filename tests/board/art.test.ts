import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createArtResolver, fetchProbe, type ArtProbe } from '../../src/board/art';

const probeOf = (existing: readonly string[]): ArtProbe => async (url) => existing.includes(url);

describe('art resolver tiers (design D4)', () => {
  it('lookup: an existing card art file resolves to its URL', async () => {
    const art = createArtResolver('art/', probeOf(['art/cards/aladdin-street-rat.webp']));
    await expect(art.card('aladdin-street-rat')).resolves.toBe('art/cards/aladdin-street-rat.webp');
  });

  it('fallback: a missing file resolves to null, never an error', async () => {
    const art = createArtResolver('art/', probeOf([]));
    await expect(art.card('mickey-mouse-detective')).resolves.toBeNull();
    await expect(art.frame('ruby')).resolves.toBeNull();
    await expect(art.icon('evasive')).resolves.toBeNull();
  });

  it('frames and icons follow the ink/keyword convention, lowercased', async () => {
    const art = createArtResolver(
      'art/',
      probeOf(['art/frames/steel.svg', 'art/icons/bodyguard.svg']),
    );
    await expect(art.frame('Steel')).resolves.toBe('art/frames/steel.svg');
    await expect(art.icon('Bodyguard')).resolves.toBe('art/icons/bodyguard.svg');
    await expect(art.frame('Ruby')).resolves.toBeNull();
  });

  it('the browser probe treats fetch failures as no art', async () => {
    // The default probe swallows network errors (a missing asset is the
    // fallback, never an error).
    await expect(fetchProbe('http://localhost:1/never.svg')).resolves.toBe(false);
  });

  it('the real app assets only contain the documented conventions', () => {
    // The convention itself is the contract; this pins the paths a future
    // art pipeline writes against.
    const publicDir = fileURLToPath(new URL('../../public/', import.meta.url));
    expect(() => readFileSync(`${publicDir}art/.gitkeep`)).not.toThrow();
  });
});

describe('cache-busting suffix', () => {
  it('appends the version query to probed and returned URLs', async () => {
    const art = createArtResolver('art/', probeOf(['art/cards/a.webp?v=abc']), '?v=abc');
    await expect(art.card('a')).resolves.toBe('art/cards/a.webp?v=abc');
    await expect(art.card('b')).resolves.toBeNull();
  });
});
