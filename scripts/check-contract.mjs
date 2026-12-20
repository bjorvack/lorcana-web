// The build-time contract gate (8.2): fails the build when the pinned
// engine build lacks a declared facade method, or when the catalog and
// snapshot artifacts do not match the pin they were exported from.
//
// Runs as `npm run build`'s prebuild step; every failure names the missing
// surface or the drifted artifact.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);

const readJson = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'));

/** The wasm module + a live session, checked against the declared surface. */
export async function checkFacadeSurface(contract) {
  const glue = await import('../src/engine/pkg/lorcana_wasm.js');
  const bytes = await readFile(
    new URL('src/engine/pkg/lorcana_wasm_bg.wasm', root),
  );
  await glue.default({ module_or_path: bytes });

  const missing = [];
  for (const method of Object.values(contract.module)) {
    if (method.status === 'available' && typeof glue[method.export] !== 'function') {
      missing.push(`module.${method.export}`);
    }
  }
  // The session-instance surface needs a live session; the committed tiny
  // catalog fixture (the engine's own wasm fixture) drives one.
  const tinyCatalog = JSON.parse(
    await readFile(new URL('tests/engine/tiny-catalog.json', root), 'utf8'),
  );
  const deck = ['abu-mischievous-monkey', 'aladdin-cornered-swordsman'].flatMap((slug) =>
    Array.from({ length: 10 }, () => slug),
  );
  const session = glue.new_game(
    0n,
    JSON.stringify([
      { player: 1, deck },
      { player: 2, deck },
    ]),
    JSON.stringify(tinyCatalog),
  );
  for (const method of Object.values(contract.session)) {
    if (method.status === 'available' && typeof session[method.export] !== 'function') {
      missing.push(`session.${method.export}`);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `the pinned engine build is missing declared facade method(s): ${missing.join(', ')}` +
        ' — bump the pin or fix src/engine/contract.json',
    );
  }
}

/** The exported artifacts must match their recorded hashes. */
export async function checkArtifactHashes() {
  const artifacts = [
    'public/catalog/set1.json',
    'public/models/trained.bpk',
    'public/formats/core.ron',
    'public/formats/infinity.ron',
  ];
  for (const path of artifacts) {
    const recorded = (await readFile(new URL(`${path}.sha256`, root), 'utf8')).trim();
    const actual = createHash('sha256').update(await readFile(new URL(path, root))).digest('hex');
    if (actual !== recorded) {
      throw new Error(
        `${path} drifted from its recorded sha256 — rerun scripts/sync-engine.sh at the pinned commit`,
      );
    }
  }
}

/** The exported artifacts must come from the commit the pin records. */
export async function checkProvenance(pin) {
  let provenance;
  try {
    provenance = await readJson('public/catalog/provenance.json');
  } catch {
    throw new Error('public/catalog/provenance.json is missing — rerun scripts/sync-engine.sh');
  }
  // The commit is the pin's identity; the source may be a URL or a local
  // checkout (CI), so only the commit is compared.
  if (provenance.commit !== pin.commit) {
    throw new Error(
      `the exported artifacts were built from ${provenance.repo ?? 'an unknown source'}@${provenance.commit}` +
        ` but the pin is ${pin.repo}@${pin.commit} — rerun scripts/sync-engine.sh`,
    );
  }
}

const isMain = process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1]);
if (isMain) {
  try {
    const pin = await readJson('engine-pin.json');
    const contract = await readJson('src/engine/contract.json');
    await checkFacadeSurface(contract);
    await checkArtifactHashes();
    await checkProvenance(pin);
    console.log('contract gate: the pinned facade and artifacts match the pin');
  } catch (error) {
    console.error(`contract gate failed: ${error.message}`);
    process.exit(1);
  }
}
