# lorcana-web

Web-native client for the Lorcana engine ([`rust-lorcana-core`](../rust-lorcana-core)): a thin TypeScript + Vite client that renders the game in a web-native presentation (not the physical card layout), lets a human play against an engine-driven heuristic AI, and spectates AI-vs-AI games. Published to GitHub Pages.

**Status: bootstrap.** No client code yet — the implementation plan lives in the OpenSpec change [`bootstrap-web-client`](openspec/changes/bootstrap-web-client/proposal.md).

## How it fits together

- **Engine** — deterministic, headless Lorcana rules engine in Rust with a parity-tested wasm facade (`lorcana-wasm`), consumed from a pinned engine commit (design D1).
- **Client** — thin by contract: all rules, legality, redaction, and AI decisions stay in the engine; JavaScript renders view-models and collects input only.
- **Data** — card catalog and format snapshot are exported from the same pinned engine commit at build time, so rules, data, and deck legality can never drift apart.
- **Deployment** — GitHub Actions → wasm-pack + Vite build → GitHub Pages.
- **Art** — locally produced (AI-generated frames/icons, per-card art) behind a convention-based loader; no official Disney/Ravensburger assets. Missing art falls back to frame + card name.

## Planned features

- Bottom-perspective board: character/action/item tokens on the board, full card frames in hand and in the hover lens, numeric inkwell meter, shared lore race track, resolution strip, history panel.
- Information display faithful to CR 2.3.0 visibility rules: public zones fully visible; hand, deck, and inkwell per-seat knowledge only; the deck is count-only for every seat.
- Human interaction driven entirely by engine-enumerated legality: play/ink/quest/challenge affordances, resolution choice panel, mulligan screen.
- Seat control modes: human, engine-side heuristic AI, and AI-vs-AI autoplay with speed/pause/step controls.

## Repository layout

```
openspec/
  specs/                  # how the system behaves (fills as changes archive)
  changes/
    bootstrap-web-client/ # the active change: proposal, design, specs, tasks
```

## Working on this repo

This repo uses the [OpenSpec](https://github.com/Fission-AI/OpenSpec) spec-driven workflow: work is planned as a change (proposal → design → specs → tasks), reviewed, implemented, then archived into the specs. See `AGENTS.md` for the working rules; `openspec list` shows active changes.

## Development

The toolchain scaffold (Vite app, engine-pin sync script, test setup) is task group 1 of the bootstrap change; this section will grow as that lands. Planned loop: `scripts/sync-engine.sh` (check out pinned engine → wasm-pack build) + `npm run dev`, with vitest and Playwright for tests.
