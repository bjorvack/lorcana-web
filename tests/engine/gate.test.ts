import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkArtifactHashes,
  checkFacadeSurface,
  checkProvenance,
} from '../../scripts/check-contract.mjs';
import { FACADE_CONTRACT } from '../../src/engine/session';

const pin = JSON.parse(readFileSync(fileURLToPath(new URL('../../engine-pin.json', import.meta.url)), 'utf8')) as {
  repo: string;
  commit: string;
};

describe('contract gate (8.2)', () => {
  it('the pinned build satisfies the declared surface', async () => {
    await expect(checkFacadeSurface(FACADE_CONTRACT)).resolves.toBeUndefined();
  });

  it('names a missing facade method', async () => {
    const stale = {
      module: { ...FACADE_CONTRACT.module, future: { export: 'notYetImplemented', status: 'available' } },
      session: {
        ...FACADE_CONTRACT.session,
        future: { export: 'alsoMissing', status: 'available' },
      },
    };
    await expect(checkFacadeSurface(stale)).rejects.toThrow(
      /missing declared facade method\(s\): module\.notYetImplemented, session\.alsoMissing/,
    );
  });

  it('the exported artifacts match their recorded hashes', async () => {
    await expect(checkArtifactHashes()).resolves.toBeUndefined();
  });

  it('a stale pin fails naming the drift', async () => {
    await expect(checkProvenance(pin)).resolves.toBeUndefined();
    await expect(
      checkProvenance({ ...pin, commit: '0'.repeat(40) }),
    ).rejects.toThrow(/but the pin is/);
  });
});
