import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The exported catalog and snapshots come from the pinned engine via
// scripts/sync-engine.sh (task 3.1); these tests pin their shape and
// self-consistency. Drift against the engine pin is CI's job (8.2).
const catalogDir = fileURLToPath(new URL('../public/catalog', import.meta.url));
const formatsDir = fileURLToPath(new URL('../public/formats', import.meta.url));

interface DefinitionLike {
  id: string;
  name: { name: string; also_named: string[] };
  inks: string[];
  cost: number;
  inkable: boolean;
  kind: Record<string, unknown>;
  classifications: string[];
}

describe('exported catalog', () => {
  const catalog: DefinitionLike[] = JSON.parse(
    readFileSync(`${catalogDir}/set1.json`, 'utf8'),
  ) as DefinitionLike[];

  it('parses as a non-empty definition list with unique ids', () => {
    expect(catalog.length).toBeGreaterThan(0);
    const ids = catalog.map((definition) => definition.id);
    expect(new Set(ids).size).toBe(catalog.length);
  });

  it('carries the fields the wasm facade and renderer need', () => {
    for (const definition of catalog) {
      expect(definition.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(definition.name.name.length).toBeGreaterThan(0);
      expect(definition.inks.length).toBeGreaterThan(0);
      expect(definition.cost).toBeGreaterThanOrEqual(0);
      expect(typeof definition.inkable).toBe('boolean');
      // Unit kinds serialize as strings ("Item"); data kinds as tagged
      // maps ({ Character: {...} }).
      const kind = definition.kind as unknown;
      if (typeof kind === 'string') {
        expect(kind.length).toBeGreaterThan(0);
      } else {
        expect(Object.keys(kind as Record<string, unknown>).length).toBe(1);
      }
    }
  });

  it('matches its recorded sha256 (drift gate input)', () => {
    const recorded = readFileSync(`${catalogDir}/set1.json.sha256`, 'utf8').trim();
    const actual = createHash('sha256').update(readFileSync(`${catalogDir}/set1.json`)).digest('hex');
    expect(actual).toBe(recorded);
  });
});

describe('bundled format snapshots', () => {
  const snapshots = readdirSync(formatsDir).filter((name) => name.endsWith('.ron'));

  it('bundles at least one format snapshot', () => {
    expect(snapshots.length).toBeGreaterThan(0);
  });

  it.each(snapshots)('%s matches its recorded sha256', (name) => {
    const recorded = readFileSync(`${formatsDir}/${name}.sha256`, 'utf8').trim();
    const actual = createHash('sha256')
      .update(readFileSync(`${formatsDir}/${name}`))
      .digest('hex');
    expect(actual).toBe(recorded);
  });
});
