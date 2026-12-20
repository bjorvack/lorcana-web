# Board and visibility

The client's design reference: how the game is laid out in a webview, how
information fidelity follows the Comprehensive Rules 2.3.0, where art comes
from, and how the engine stays pinned. The behavioral contract for visibility
lives in `openspec/specs/` (the `visibility-rules` capability); this document
maps each rule to its CR citation and to the implementing code.

## Layout

The board is Hearthstone-derived, per design D5 of the bootstrap change:
your seat at the bottom, the opponent at the top, play rows adjacent to the
midline, private zones on their own edge.

- **Opponent edge (top):** card backs with a count, identity panel (name,
  turn/phase indicator, lore, inkwell meter, deck/discard/hand counts).
- **Play rows:** compact tokens — portrait-shaped for characters, flatter
  shapes for actions/items — carrying effective stats, damage, ready/drying
  badges, stack depth, and modifier chips.
- **Midline:** the shared lore race track (both totals to 20) and the
  resolution strip (the ordered bag, CR 7.1.2.1).
- **Viewer edge (bottom):** the hand as full card frames, the identity panel,
  and the inkwell meter with the once-per-turn ghost droplet.
- **Left edge:** the history panel, newest last, collapsible to an icon on
  narrow viewports (responsive degradation: history collapses first, the
  discard folds into its count, the inkwell reflows to a horizontal row).
- **End turn** sits under the viewer's row; challenge targeting highlights
  the enumerated defenders.

Implementation: `src/board/render.ts` (diff-apply DOM) and
`src/board/board.css` (the grid). The pure model feeding it is
`src/board/board.ts` — the renderer never reads game state directly.

## Visibility matrix

The client derives everything from one seat's redacted view
(`viewFor(seat)`) plus the card catalog. A card renders **with a face** if
and only if its view entry carries `definition_id` (design D6); the client
keeps no separate knowledge bookkeeping. The mapping lives in
`src/board/visibility.ts` (`renderKind`), table-tested in
`tests/board/visibility.test.ts`.

| Zone | What renders | CR | Code |
| --- | --- | --- | --- |
| Discard | Faces for every viewer, browsable, always | 7.6.2 | `renderKind('Discard')` |
| Bag (resolution strip) | Ordered pending effects with sources, identical for all viewers | 7.1.2.1 | strip chips from the facade's pending view |
| Play | Faces for visible definitions; unknown cards as anonymous tokens | 7.4.2.1 | `renderKind('Play')` |
| Hand (own) | Full faces | 7.3.2 | `renderKind('Hand')` |
| Hand (other) | Count and backs only — never faces or partial information | 7.3.2 | `renderKind('Hand')` |
| Deck (everyone, including the owner) | Count and backs only; deck-top looks show while the effect grants knowledge and not after | 7.2.2 | `renderKind('Deck')` returns count-only even if the view leaks faces |
| Inkwell (status) | Total count and ready/exerted split as droplets, public and identical | 7.5.4 | meter drops from `instance.exerted` |
| Inkwell (identity, turn-action inked) | Public to every viewer | 4.2.1.1 | `renderKind('Inkwell')` |
| Inkwell (identity, effect-inked from the owner's hand) | Owner only | 4.2.3.2 | `renderKind('Inkwell')` |
| Inkwell (identity, effect-inked from another zone) | Only viewers who saw the card in its source zone | 7.5.6 | `renderKind('Inkwell')` |

### Rules behind the matrix

- **Public zones are fully rendered.** Discards stay face up (CR 7.6.2) and
  the bag is ordered and identical for both players (CR 7.1.2.1). Counting a
  zone is always possible.
- **Hands are private.** Only the owning seat sees faces (CR 7.3.2); other
  seats get a count, never partial information.
- **The deck is count-only for everyone** (CR 7.2.2) — the client suppresses
  deck faces even if the engine's view would supply them. A deck-top look
  during an effect shows the looked-at cards only while the choice is open.
- **The inkwell meter is public** (CR 7.5.4): total and ready/exerted split
  as droplets. While the active player still has their once-per-turn ink,
  the meter shows a ghost droplet and inkable hand cards show the ink
  affordance.
- **Inkwell identities follow the knowledge tiers.** Turn-action inked cards
  are known to everyone (CR 4.2.1.1); effect-inked from the owner's hand to
  the owner only (CR 4.2.3.2); effect-inked from another zone only if the
  card was visible in its source zone (CR 7.5.6). Unknown cards render as
  anonymous ink tokens, never as backs of a known definition.
- **Knowledge grows only through effects** (CR 7.1.4). Reveals arrive through
  the event stream and refreshed views — never client-side guessing — and
  update exactly the seats the effect entitles.
- **No free look at the inkwell** (CR 7.5.4): clicking an anonymous ink token
  reveals nothing.
- **A public replay of knowledge:** every seat's rendered state is
  reproducible from events and views alone — the client holds no hidden
  state.

### Effective values and keywords

Board tokens carry the engine's effective strength/willpower/lore/cost;
modifier deltas render as signed chips with the contributing source in the
hover lens, and continuous modifiers whose amounts the view redacts show a
"printed values only" marker instead of a guess. Keyword badges distinguish
printed from granted families; reminder text lives in the lens. Shift is a
play option, not a badge.

## Art pipeline

All art is locally produced or procedural (design D4); no official
Disney/Ravensburger assets ship. The loader (`src/board/art.ts`) probes
convention-based paths under `public/art/` and treats a missing file as the
fallback, never an error:

| Path | Purpose | Fallback |
| --- | --- | --- |
| `art/cards/<slug>.webp` | per-card transformed art | ink-colored frame + centered name |
| `art/frames/<ink>.svg` | per-ink frame chrome (cost pip, stat corners) | procedural CSS frame |
| `art/icons/<keyword>.svg` | keyword badges | text badge |

Unknown (redacted) cards render as anonymous ink tokens — no art, no
back-with-a-definition (CR 7.4.2.1 / 7.5.4). The tiers the loader resolves
are lookup → frame + name fallback → anonymous ink token
(`tests/board/art.test.ts`, `e2e/lens.spec.ts`).

## Engine pin workflow

The client consumes the engine from one recorded commit
(`engine-pin.json`: repo + commit). `scripts/sync-engine.sh`:

1. fetches the pinned commit (the sibling checkout may carry it before a
   push; CI uses the authenticated checkout with the `ENGINE_TOKEN`
   secret),
2. builds `lorcana-wasm` with `wasm-pack --target web --release` into the
   gitignored `src/engine/pkg/`,
3. exports the card catalog (`lorcana-cli export-catalog`) and the format
   snapshots into `public/`, with sha256 sidecars and a
   `public/catalog/provenance.json` recording the exporting commit.

`npm run build` runs the contract gate (`scripts/check-contract.mjs`): the
build fails, naming the gap, when the pinned build lacks a declared facade
method (the surface lives in `src/engine/contract.json`, shared with the
typed wrapper in `src/engine/session.ts`) or when the artifacts drift from
the pin. Bumping the engine is one commit that changes the pin; CI fetches
and builds the new artifacts on the next run.

Rules baseline: Comprehensive Rules 2.3.0 plus current official English card
text. Where a rules question arises, it is verified against the official
comprehensive rules and recorded with its citation (the challenge-defender
rule, CR 4.6.4.2, was verified this way during the bootstrap).
