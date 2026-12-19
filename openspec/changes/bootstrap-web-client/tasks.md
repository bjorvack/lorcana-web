# Tasks

## 1. Repo bootstrap and toolchain

- [x] 1.1 Scaffold the Vite + TypeScript app (`src/`, `index.html`, `tsconfig`, `vite.config`), add vitest and playwright dev-dependencies, and a `README.md` describing the repo's purpose and the engine-pin model. Verify: `npm run dev` serves a placeholder page and `npm test` runs one trivial vitest.
- [x] 1.2 Add the engine pin file (`engine-pin.json` or equivalent: repo URL + commit) and `scripts/sync-engine.sh` that checks out the pinned commit, runs `wasm-pack build --target web --release -p lorcana-wasm`, and installs the pkg into a gitignored `src/engine/pkg/`. Verify: running the script produces a loadable wasm module from a trivial node script.
- [x] 1.3 Write the typed facade contract wrapper (`src/engine/session.ts`) declaring the full consumed surface (setup, awaiting, view, enumerate, submit, result, validate deck, event tail, bag/pending-choice views, agent stepping, effective characteristics) with the currently-available subset marked. Verify: a contract unit test fails loudly naming any method missing from the pinned build.

## 2. Game session layer (current facade subset)

- [x] 2.1 Implement session lifecycle over the wrapper: create from seed + seat specs + catalog, expose `awaiting`/`view`/`enumerate`/`submit`/`result` with errors surfaced as typed rejections. Verify: vitest drives a full first-action game headlessly in node (wasm-bindgen test equivalent) and matches the engine's recorded step count.
- [x] 2.2 Implement event-tail polling behind a feature flag (falls back to view diffing until `eventsSince` lands in the pin). Verify: vitest asserts the animation queue receives events in commit order once the facade method exists; diff fallback asserted until then.
- [x] 2.3 Implement the `GameHost` loop: poll → seat control lookup → (AI: engine step | human: wait for input) → apply → enqueue animations → unlock. Verify: vitest simulates a scripted human vs scripted game to completion with input-lock state transitions asserted.

## 3. Data pipeline and bundled content

- [x] 3.1 Add catalog export to the build: script (or engine CLI invocation) converting the pinned engine's `cards/*.ron` to `public/catalog/set1.json` plus copying the format snapshot; wire into `sync-engine.sh` and CI. Verify: exported catalog parses, contains the full supported set, and matches the pinned commit (hash recorded).
- [x] 3.2 Bundle two legal decklists (`public/decks/*.json`), load deck validation from the committed snapshot, and render validation diagnostics in the setup screen. Verify: a copy-limit-violating deck shows the engine's diagnostics; both bundled decks validate.

## 4. Board rendering (static first)

- [x] 4.1 Implement the pure view-model (`board.ts`): seat view + catalog → zone lists, token stats, meter values, lore totals, strip chips, history entries. Verify: vitest table tests over fixture views (opening hand, mid-game, challenge, resolution states).
- [x] 4.2 Implement the visibility mapping: per zone produce render flags (faces vs anonymous tokens vs count-only) strictly from `definition_id` presence; deck is count-only for every seat even if the view leaks owner deck faces. Verify: vitest covers each rule in `visibility-rules` (hand, deck, discard, bag, inkwell tiers, play facedown).
- [x] 4.3 Implement the DOM/CSS renderer (`render.ts`) with the D5 layout: perspective rows, resolution strip, inkwell meter (ready/exerted/ghost droplets), shared lore race track, deck/discard stacks, identity panels, history panel. Verify: playwright smoke renders a started game and asserts zone presence, counts, and meter state.
- [x] 4.4 Animate from the event stream: card moves, damage counters, exert/readiness flips, lore advances, reveal flips; input locked during playback. Verify: playwright test performs a play action and asserts the animation queue drains before input unlocks.

## 5. Card visuals and art conventions

- [x] 5.1 Implement hand card frames (cost, ink chip, name, type, stats, text, keyword badges) and the hover lens for board tokens; distinct token shapes for characters vs actions/items. Verify: playwright asserts lens opens on hover with full text and closes without board changes.
- [x] 5.2 Implement the asset loader convention (`art/frames/<ink>.svg`, `art/icons/<keyword>.svg`, `art/cards/<slug>.webp`) with frame + centered-name fallback when art is missing, and anonymous ink-token rendering for unknown cards. Verify: vitest covers lookup → fallback → anonymous tiers; a fixture art file renders as art.
- [x] 5.3 Add modifier display: signed stat/cost delta chips from effective-characteristic data (with a "printed values only" marker until the facade addition lands) and printed-vs-granted keyword distinction. Verify: vitest table tests over modifier fixtures (buff, debuff, cost reduction, granted keyword).

## 6. Player interaction

- [x] 6.1 Render affordances strictly from enumeration (play/ink on hand cards, quest/challenge/ability on objects, end turn) with locked-state styling during opponent turn/resolution. Verify: playwright asserts no affordance appears for actions absent from enumeration (e.g. quest blocked by Reckless).
- [x] 6.2 Implement ink action (drag + click fallback, once-per-turn ghost droplet) and play variants (normal/Shift/sing/Bodyguard entry) submitting exactly the enumerated action. Verify: playwright drives an ink + a shift play from the bundled decks.
- [x] 6.3 Implement challenge targeting with drag or click-click, legal-target highlighting, and mutual damage/banish preview before confirm. Verify: playwright declares a challenge via preview and asserts the submitted action matches enumeration.
- [x] 6.4 Implement the resolution choice panel for all decision types (optional, mode(s), cards, players, name, cost branch, bag ability, ordering bottom-to-top, replacement), constrained to candidates. Verify: vitest maps panel outputs to submitted actions 1:1 for each type; playwright runs an ordering request.
- [x] 6.5 Implement the mulligan screen (subset select, confirm, empty = keep). Verify: playwright completes both mulligans from a fresh game.

## 7. AI and autoplay

- [x] 7.1 Bump the engine pin when the facade additions land and enable agent stepping (heuristic AI per seat) in `GameHost`, keeping engine-side decisions authoritative. Verify: same-seed client game matches the native arena runner's choices and result (parity assertion in engine repo; here: replayed decision log matches).
- [x] 7.2 Implement autoplay controls (pause/resume, single-step, two speeds) with minimum dwell time and an acting-seat indicator. Verify: playwright pauses mid-resolution, steps once, and asserts exact state resume.
- [x] 7.3 Implement AI-vs-AI mode: both seats AI, spectator perspective, final board remains browsable after the result. Verify: playwright runs a full AI-vs-AI game to a displayed result.

## 8. Deployment

- [x] 8.1 Add the GitHub Actions workflow: engine checkout at pin → wasm build → vitest → playwright (headless chromium) → Vite build → Pages deploy on default branch. Verify: workflow run publishes the site and a fresh visitor can start and finish a game.
- [x] 8.2 Add the build-time contract gate: fail the build when the pinned facade lacks a declared method or the catalog/snapshot hash does not match the pin. Verify: temporarily stale pin fails CI with the missing surface named.

## 9. Documentation

- [ ] 9.1 Write the client design doc (`docs/board-and-visibility.md`): layout reference (Hearthstone-derived conventions), the CR 2.3.0 visibility matrix with rule citations, art pipeline conventions, and the engine-pin workflow. Verify: doc reviewed against `visibility-rules` spec — every rule in the spec appears with its CR citation.
- [ ] 9.2 Update the README with setup (node + rust toolchain + wasm-pack), local dev loop (`sync-engine.sh`, `npm run dev`), test commands, and deployment notes. Verify: a fresh machine walkthrough succeeds using only the README.

## Workflow follow-up

- Engine-side companion change (in `rust-lorcana-core`, own OpenSpec): facade additions (agent stepping, event tail, bag/pending-choice views, effective characteristics, inkwell knowledge states per CR 4.2.1.1/4.2.3.2/7.5.6, deck redaction fix) — tracked there; this repo bumps the pin in task 7.1.
- Replay/theater mode (timeline scrub via `ReplayAgent`), inspector overlay, and hot-seat: future changes after bootstrap.
