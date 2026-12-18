# Proposal

## Why

The Lorcana engine (`rust-lorcana-core`) is deterministic, headless, and already exposes a parity-tested wasm facade — but it has no visual interface. We want a webview-first client, published on GitHub Pages, that renders the game in a web-native presentation (not the physical card layout), supports human play against an AI, AI-vs-AI spectating, and doubles as a validation surface for the engine. Everything visual must be produced locally (AI-generated frames/icons, transformed art) so no official assets ship.

## What Changes

- Create a new TypeScript + Vite client repo (`lorcana-web`) that consumes the engine through the existing `lorcana-wasm` facade, built against a pinned engine commit.
- Add a session layer that drives the game loop: poll the awaiting seat, enumerate legal actions, submit, and stream the event log for animation.
- Render a web-native board: bottom-perspective layout, character/action/item tokens on the board (full card frames only in hand and on hover), numeric inkwell meter, shared lore race track, public resolution strip for the bag, history panel.
- Render information strictly per CR 2.3.0 visibility rules: public zones (play, discard, bag) fully visible; private zones (hand, deck, inkwell) per-seat knowledge only; inkwell faces only when legitimately revealed (hand-inked → all, effect-inked from hand → owner, effect-inked from deck → nobody); deck is count+backs even for the owner.
- Provide human interaction surfaces driven entirely by the engine's enumerated legality: play/ink/quest/challenge affordances, resolution choice panel (optional, modes, selections, ordering, replacements), mulligan screen.
- Provide seat control modes: human seat, heuristic AI seat (engine-side), and AI-vs-AI autoplay with speed/pause/step controls and spectator-friendly presentation.
- Ship a build/deploy pipeline: wasm-pack build of the pinned engine, catalog exported from engine card data at build time, static site published to GitHub Pages.
- Integrate locally produced art (AI-made frames/icons, per-card art files with a name fallback) behind a convention-based asset loader.

## Capabilities

### New Capabilities

- `engine-session`: Client-side game session over the wasm facade — setup, decision polling, action submission, event stream, and game result; the contract the rest of the UI depends on.
- `visibility-rules`: Information fidelity per seat — what the client may render in each zone, following CR 2.3.0 public/private zone rules and the inkwell knowledge tiers.
- `board-rendering`: The visual board — perspective layout, zone presentation, token/card visuals, inkwell meter, lore race track, resolution strip, and history.
- `player-interaction`: Human input — legal-action affordances, resolution choice panel, bag ordering, mulligan, and challenge targeting, always derived from engine legality.
- `autopilot-modes`: Seat control — human, engine-driven heuristic AI, and AI-vs-AI autoplay with playback controls.
- `site-deployment`: Build and delivery — pinned engine wasm build, catalog export from engine card data, and GitHub Pages publishing.

### Modified Capabilities

- None (greenfield repo; the engine-side facade additions are tracked as a separate change in `rust-lorcana-core` and consumed here as a versioned contract).

## Impact

- New codebase: TypeScript + Vite app in this repo (no framework dependency beyond the toolchain).
- Cross-repo dependency: `rust-lorcana-core` facade additions (agent stepping, event tail, bag/pending-choice views, effective characteristics, inkwell visibility states, deck redaction fix). This repo pins an engine commit; until those additions land, the client builds against the current facade subset.
- Data pipeline: `cards/*.ron` → catalog JSON export at build time from the engine checkout; format snapshot for deck validation.
- Assets: `public/art/` frames/icons/cards produced by a separate local AI art pipeline; the client only depends on the file convention and falls back to frame + name.
- Deployment: GitHub Actions workflow → wasm-pack + Vite build → GitHub Pages.
