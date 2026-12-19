# AGENTS.md — lorcana-web

## What this repo is

Web client for the Lorcana engine (`rust-lorcana-core`, sibling repo). A thin TypeScript + Vite client over the engine's wasm facade (`lorcana-wasm`), published to GitHub Pages. All game rules, legality, redaction, and AI decisions live in the engine; this repo renders and collects input.

**Current state:** bootstrap. The only content is the OpenSpec change `bootstrap-web-client`; client code lands by executing its tasks.

## Source of truth

- `openspec/specs/` — how the system behaves (populated as changes are archived).
- `openspec/changes/bootstrap-web-client/` — the active change:
  - `proposal.md` — why and what
  - `design.md` — decisions D1–D10 (binding)
  - `specs/` — requirements per capability (`engine-session`, `visibility-rules`, `board-rendering`, `player-interaction`, `autopilot-modes`, `site-deployment`)
  - `tasks.md` — the implementation checklist

Read the change before writing any code. Work happens through OpenSpec changes (propose → apply → archive); use the OpenSpec skills rather than freelancing the workflow. Tick tasks in `tasks.md` as you complete them.

## Non-negotiables (from design.md)

- **Thin client.** Never duplicate game state, rules, or legality client-side. The client renders what seat views say and submits what enumeration offers.
- **Pinned engine.** The engine wasm comes from a pinned commit (`engine-pin.json` + `scripts/sync-engine.sh`, D1). Never vendor or edit engine code here; `src/engine/pkg/` is gitignored build output.
- **Visibility is mechanical.** A card renders face-up iff its view entry carries `definition_id` (D6). The owner's deck is always count-only, even if a view leaks deck faces — the engine owns that redaction fix.
- **No UI framework.** Pure view-model (`board.ts`: seat view → serializable layout data) + diff-apply DOM/CSS renderer (`render.ts`) (D3). Keep `board.ts` browser-free so it stays unit-testable.
- **Enumeration is the only input path.** Affordances and submissions derive strictly from the engine's enumerated actions; invalid submissions must be structurally impossible (player-interaction spec).
- **No official assets.** All art is locally produced or procedural (D4). Missing art = frame + name fallback, never an error; unknown cards render as anonymous ink tokens.

## Conventions

- Tests per D10: vitest for view-model/visibility logic, Playwright for browser flows, plus a pinned-facade contract test that fails loudly naming missing methods.
- `.codegraph/` is indexed and gitignored; use `codegraph explore` for code navigation in this repo.
- The engine-side companion change (facade additions: agent stepping, event tail, pending-choice views, effective characteristics, inkwell knowledge states, deck redaction) is tracked in `rust-lorcana-core`, not here — this repo bumps the pin when it lands (task 7.1).
