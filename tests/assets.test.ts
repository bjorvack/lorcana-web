import { describe, expect, it } from 'vitest';
import { ASSET_VERSION, VERSION_QUERY, versioned } from '../src/assets';

describe('asset versioning', () => {
  it('stamps URLs with the build-time content hash of public/', () => {
    expect(ASSET_VERSION).toMatch(/^[0-9a-f]{12}$/);
    expect(VERSION_QUERY).toBe(`?v=${ASSET_VERSION}`);
    expect(versioned('models/trained.bpk')).toBe(`models/trained.bpk?v=${ASSET_VERSION}`);
  });
});
