// Generates deterministic seat-view fixtures for the board view-model
// table tests by driving the pinned wasm engine. Rerun after an engine
// pin bump: `node scripts/generate-board-fixtures.mjs`.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const glue = await import('../src/engine/pkg/lorcana_wasm.js');
const bytes = await readFile(new URL('../src/engine/pkg/lorcana_wasm_bg.wasm', import.meta.url));
await glue.default({ module_or_path: bytes });

const catalog = JSON.parse(
  await readFile(new URL('../tests/engine/tiny-catalog.json', import.meta.url), 'utf8'),
);
const deck = ['abu-mischievous-monkey', 'aladdin-cornered-swordsman'].flatMap((slug) =>
  Array.from({ length: 10 }, () => slug),
);
const seats = JSON.stringify([
  { player: 1, deck },
  { player: 2, deck },
]);

const session = glue.new_game(0n, seats, JSON.stringify(catalog));
const enumerate = () => JSON.parse(session.enumerate());
const submit = (action) => session.submit(JSON.stringify(action));

const actionKind = (action) => {
  if (action.Command !== undefined) return Object.keys(action.Command)[0];
  if (action.Mulligan !== undefined) return 'Mulligan';
  return 'Choice';
};

// Develop the board as far as possible each turn so the fixtures reach
// play, ink, quest, and challenge states deterministically.
const preference = ['PlayCard', 'Ink', 'Quest', 'ActivateAbility', 'EndTurn', 'Mulligan'];
const pick = (legal) => {
  for (const kind of preference) {
    const match = legal.find((action) => actionKind(action) === kind);
    if (match !== undefined) return match;
  }
  return legal[0];
};

const fixtures = {};
const pending = new Set(['mid-game', 'challenge', 'post-challenge', 'quested']);
const capture = (label) => {
  if (!pending.has(label)) return;
  pending.delete(label);
  fixtures[label] = JSON.parse(session.viewFor(1n));
  console.log(`captured ${label} (turn ${fixtures[label].turn.number})`);
};

capture.openingHand = () => {
  if (!fixtures['opening-hand']) {
    fixtures['opening-hand'] = JSON.parse(session.viewFor(1n));
    console.log('captured opening-hand');
  }
};
capture.openingHand();

// Keep the viewer's seat developing; quest once characters exist, then
// challenge, so all board milestones appear.
let quested = false;
for (let step = 0; step < 60 && pending.size > 0; step += 1) {
  if (session.awaiting() === undefined) break;
  const legal = enumerate();
  let action = pick(legal);
  let kind = actionKind(action);
  if (kind === 'Quest' && !quested) {
    quested = true;
  } else if (quested && kind === 'Quest') {
    // After the first quest, prefer challenges over further quests.
    const challenge = legal.find((candidate) => actionKind(candidate) === 'Challenge');
    if (challenge !== undefined) {
      action = challenge;
      kind = 'Challenge';
    }
  }
  if (kind === 'Challenge') capture('challenge'); // both rows populated, pre-combat
  submit(action);
  if (kind === 'Challenge') capture('post-challenge'); // damage counters applied
  if (kind === 'PlayCard' && !fixtures['mid-game']) capture('mid-game');
  if (kind === 'Quest') capture('quested');
}

await mkdir(new URL('../tests/board/fixtures/', import.meta.url), { recursive: true });
for (const [name, view] of Object.entries(fixtures)) {
  await writeFile(
    new URL(`../tests/board/fixtures/${name}.json`, import.meta.url),
    `${JSON.stringify(view, null, 2)}\n`,
  );
  const objects = Object.keys(view.objects ?? {}).length;
  const inkwell = Object.values(view.instances).filter(
    (instance) => instance.location?.zone === 'Inkwell',
  ).length;
  const lore = JSON.stringify(view.lore);
  console.log(`${name}: turn ${view.turn.number} phase ${view.turn.phase}, objects ${objects}, inkwell ${inkwell}, lore ${lore}`);
}
