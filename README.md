# lorcana-web

Web-native client for the Lorcana engine ([`rust-lorcana-core`](https://github.com/bjorvack/rust-lorcana-core)): a thin TypeScript + Vite client that renders the game in a web-native presentation (not the physical card layout), lets a human play against an engine-driven heuristic AI, and spectates AI-vs-AI games. Published to GitHub Pages: **https://bjorvack.github.io/lorcana-web/**

**Status:** playable end to end — setup, mulligans, board, interaction, and AI seats. The implementation follows the OpenSpec change [`bootstrap-web-client`](openspec/changes/bootstrap-web-client/proposal.md).

## How it fits together

- **Engine** — deterministic, headless Lorcana rules engine with a parity-tested wasm facade (`lorcana-wasm`), consumed from a pinned engine commit (`engine-pin.json`).
- **Client** — thin by contract: all rules, legality, redaction, and AI decisions stay in the engine; JavaScript renders view-models and collects input only. Every affordance is one enumerated action.
- **Data** — card catalog and format snapshots are exported from the same pinned engine commit at build time, so rules, data, and deck legality can never drift. `npm run build` runs a contract gate that fails on drift.
- **Deployment** — GitHub Actions on `main` fetches the pinned engine, builds the wasm, runs vitest + Playwright, and publishes `dist/` to GitHub Pages.
- **Art** — locally produced (AI-generated frames/icons, per-card art) behind a convention-based loader; no official Disney/Ravensburger assets. Missing art falls back to frame + card name.
- **Visibility** — information fidelity follows CR 2.3.0; the rules-to-code matrix lives in [`docs/board-and-visibility.md`](docs/board-and-visibility.md).

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22+ | `node --version` |
| npm | 10+ | ships with Node |
| Rust | stable via rustup | `rustup` must manage the toolchain (a bare homebrew rustc misses the wasm target and `rust-toolchain.toml`) |
| wasm-pack | 0.13+ | `cargo install wasm-pack` or `brew install wasm-pack` |
| jq | any | used by the deploy workflow to read the pin |

The Rust toolchain needs the wasm target once:

```sh
rustup target add wasm32-unknown-unknown
```

## Local development

```sh
npm ci                     # install client dependencies
./scripts/sync-engine.sh   # fetch the pinned engine, build the wasm, export catalog + snapshots
npm run dev                # dev server at http://localhost:5173/lorcana-web/
```

`sync-engine.sh` clones the engine into `build/engine/` (gitignored), checks
out the pin, builds `lorcana-wasm` into the gitignored `src/engine/pkg/`, and
exports the card catalog + format snapshots into `public/` with sha256
sidecars. Rerun it after changing `engine-pin.json`. Point it at a local
engine checkout with `LORCANA_ENGINE_SOURCE=/path/to/rust-lorcana-core`.

## Tests

```sh
npm test               # vitest: facade contract, view-model, visibility, gate
npm run test:e2e       # Playwright, headless Chromium, against the dev server
```

Playwright starts its own dev server (`playwright.config.ts`) and runs with
one worker — the engine boot and dev server make parallel runs flaky.

## Deployment

Pushing `main` runs `.github/workflows/deploy.yml`: it fetches the engine
commit recorded in `engine-pin.json` (via the `ENGINE_TOKEN` repository
secret — the engine repo is private), builds the wasm, exports the catalog,
runs both test suites, builds with the contract gate, and publishes `dist/`
to GitHub Pages. A pin bump makes the next run fetch and build the new
engine artifacts; an unpublished pin fails loudly.

## Working on this repo

This repo uses the [OpenSpec](https://github.com/Fission-AI/OpenSpec)
spec-driven workflow: work is planned as a change (proposal → design → specs
→ tasks), reviewed, implemented, then archived into `openspec/specs/`. See
`AGENTS.md` for the working rules; `openspec list` shows active changes.
