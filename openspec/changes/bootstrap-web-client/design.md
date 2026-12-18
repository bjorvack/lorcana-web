# Design

## Context

The engine repo (`rust-lorcana-core`) provides a deterministic, headless engine with a parity-tested wasm facade (`lorcana-wasm`): `new_game`, `awaiting`, `viewFor`, `enumerate`, `submit`, `result`, `validate_deck`. A GitHub Pages client is greenfield. This repo owns the client; engine-side facade additions are owned by the engine repo and consumed here through a declared, pinned contract (see `engine-session` spec).

Design references: Hearthstone's board conventions (bottom perspective, corner resources, playable-card glow, end-turn pulse), MTG Arena/LoR for explicit resolution queues and tap grammar, Marvel Snap for minimal chrome. Visual identity: "everything is ink" — procedural SVG/CSS effects on an ink-themed board.

## Goals / Non-Goals

**Goals:**
- A thin client: all rules, legality, redaction, and AI decisions stay in the engine; JS renders and collects input only.
- CR-faithful information display, derived mechanically from seat views and events (no client-side knowledge bookkeeping).
- Web-native presentation: board tokens instead of card frames, with the card frame as a hover lens.
- Reproducible builds and drift-proof data (engine pin for wasm + catalog + snapshot).
- Spectator-first playback (AI-vs-AI) sharing the same renderer as play mode.

**Non-Goals:**
- No networking/multiplayer; single-machine, single-viewer sessions.
- No trained-model AI in v1 (heuristic agent only).
- No card-facet editing, deck builder, or collection features.
- No official Disney/Ravensburger assets; all art is locally produced or procedural.

## Decisions

### D1 — Engine binding: pinned-checkout build, not an npm package
CI checks out `rust-lorcana-core` at a pinned commit, runs `wasm-pack build --target web --release -p lorcana-wasm`, and the Vite build imports the pkg output from a gitignored `src/engine/pkg/`. Local dev uses `scripts/sync-engine.sh` (same steps).
- *Why not a registry*: keeps the engine private and the pin one line; no cross-repo versioning chore.
- *Why not a git submodule*: same benefit without `.git` coupling; the pin lives in one config file.
- Contract enforcement: a small typed wrapper (`src/engine/session.ts`) declares the full expected surface; if the pinned facade lacks a method, TS compilation (or a smoke test) fails with the missing name.

### D2 — Game loop: poll `awaiting`, branch on seat control
Single owner object (`GameHost`) holds the session and a control state per seat (`human` | `ai`). Loop: poll `awaiting()` → if ended, stop; if the seat is AI, call the facade's agent step; if human, refresh view + enumeration and wait for input. After every applied action, read the event tail and play animations before unlocking input (input-lock requirement in `player-interaction`).
- *Alternative considered*: pushing actions from Rust via callbacks — rejected; polling is simpler, testable from node, and sufficient.

### D3 — Rendering: pure view-model + DOM/CSS, no framework
`board.ts` is a pure function: `(seatView, catalog, knowledge) => BoardViewModel` (zone lists, token stats, meter values, strip chips, affordances). `render.ts` applies the view-model to DOM with CSS transitions; effects (ink splatters, quest droplets, clash overlay) are SVG/CSS only. Unit-testable without a browser.
- *Why no framework*: the state is engine-owned; reactivity would duplicate it. A diff-apply renderer over a serializable view-model is small and deterministic.
- *Alternative considered*: Preact/Svelte — nicer ergonomics, but adds a dependency and state ownership split for little gain at this scope.

### D4 — Card visuals: tokens on board, frames in hand and lens
Board objects render as tokens (portrait bust for characters; scroll/relic shapes for actions/items in transit). Full frames exist in the hand and in the hover lens. Asset conventions:
- `public/art/frames/<ink>.svg` — AI-generated frame per ink (frame + cost pip + stat corner chrome).
- `public/art/icons/<keyword>.svg` — keyword badges.
- `public/art/cards/<slug>.webp` — per-card transformed art, added incrementally by the local AI art pipeline (outside this repo's build).
- Fallback: frame + centered card name (always renderable with zero art). Art lookup is convention-based at runtime; a missing file is the fallback, not an error.
- 7.4.2.1/7.5.4 note: unknown cards render as anonymous ink tokens (no art, no back-with-definition).

### D5 — Layout (landscape-first)
Opponent hand (backs, top) → opponent play row → resolution strip (midline) → viewer play row → viewer identity + hand fan + inkwell meter (bottom-left) + deck/discard (bottom-right), End Turn control right edge, shared lore race track along the top edge, history panel left edge (collapsible). Narrow viewport: history → icon, discard folds into deck stack, inkwell becomes a horizontal row above the hand.

### D6 — Knowledge model: derive from `definition_id` presence
A card renders with a face iff its view entry carries `definition_id`; otherwise it renders as an anonymous token. The client keeps no separate "what I saw" state; reveals arrive through events + refreshed views. This mechanically satisfies the `visibility-rules` spec, including the inkwell tiers (engine sets per-source visibility per CR 4.2.1.1 / 4.2.3.2 / 7.5.6) and deck count-only rendering (the client ignores any definition data the view may carry for the owner's deck).

### D7 — Choice panel driven by enumeration + pending-choice context
The panel is rendered from the enumerated answers, enriched by the facade's pending-choice accessor (request type, chooser, source context) for titles and explanations. Ordering requests use a drag-to-arrange list; the final arrangement is submitted bottom-to-top. Invalid submissions are structurally impossible (only candidates are selectable).

### D8 — AI: engine-side heuristic stepping
The facade exposes per-seat agent stepping (`setAgent`/`autoStep` equivalent, exact names set by the engine change). Parity with the native arena runner under the same seed is asserted in the engine repo and relied on here (same choices, same result) — the client adds only pacing.

### D9 — CI: build + test + deploy
GitHub Actions: (1) checkout engine at pin → wasm-pack → vitest unit tests (view-model, visibility mapping) → playwright smoke (start bundled game, play N steps headlessly) → Vite build; (2) deploy `dist/` to Pages on default branch. Engine pin bump = one commit changing the pin file.

### D10 — Testing strategy
- Unit: view-model purity (view JSON → layout data), visibility mapping table (each CR zone rule → expected render flags), inkwell knowledge tiers, ordering submission mapping.
- Component (playwright): affordances appear only for enumerated actions; choice panel candidates match enumeration; mulligan flow.
- Smoke: full bundled game played to completion headlessly with the heuristic agent on both seats.
- Contract: pinned-facade surface test (declared methods exist).

## Risks / Trade-offs

- [Engine facade additions land late] → The client compiles against the current facade subset; the declared contract makes gaps explicit and the smoke test degrades (view/submit only) until the additions land. Phased tasks reflect this.
- [Effective stats/keywords are not fully in `GameView` today (continuous modifier amounts are redacted)] → the engine-side change must expose effective characteristics and active keyword families per object; until then the client renders printed values with a "stale stats" marker rather than guessing.
- [Deck-order leak in current `view_for` (owner sees own deck faces)] → client ignores it (D6), engine repo owns the redaction fix; a regression test here asserts the client never renders deck faces even from a leaking view.
- [Procedural art quality] → the fallback (frame + name) is always acceptable; art is progressive enhancement only.
- [Enumeration size on complex turns] → candidate lists are bounded by hand/board size; if profiling shows cost, cache per decision point (same surface, no engine change).
- [wasm bundle size] → engine is already wasm-clean and small; no burn/NN dependency ships in v1.

## Migration Plan

Greenfield: bootstrap repo → engine pin (current facade subset) → static render behind the specs' phases → interaction → AI/autoplay → art integration → Pages deploy. Rollback = stop deploying; no users exist initially. The engine pin allows freezing the client while engine changes land.

## Open Questions

- Exact facade method names/JSON shapes for the new additions (owned by the engine repo's change; this repo's contract wrapper adapts).
- Spectator seat choice for AI-vs-AI (default: seat 1 perspective) — can be revisited during UI polish.
