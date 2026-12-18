# Spec Delta

## Purpose

Build and delivery: how the client gets its engine, its card data, and how it reaches users on GitHub Pages.

## ADDED Requirements

### Requirement: Pinned engine build

The client build SHALL consume the engine wasm facade from a pinned commit of the engine repository. Bumping the engine SHALL be a single recorded change (the pin), and the same build SHALL be reproducible from the same pin.

#### Scenario: Reproducible build
- **WHEN** two CI runs build from the same pin
- **THEN** both produce a client driving the same engine version

### Requirement: Catalog and snapshot freshness

The build SHALL export the card catalog from the pinned engine commit's card data at build time and SHALL bundle the format snapshot for client-side deck validation. The catalog, the snapshot, and the wasm SHALL all originate from the same pin so rules, data, and legality can never drift apart.

#### Scenario: Card data changed upstream
- **WHEN** a card definition changes in the engine repo and the pin is bumped
- **THEN** the next build's catalog contains the change and deck validation uses the matching snapshot

### Requirement: Pages delivery

The repository SHALL publish the built client to GitHub Pages from the default branch. A visitor opening the published URL SHALL reach the setup screen, be able to start a game from bundled decks, and play it to completion in the browser.

#### Scenario: Fresh visitor
- **WHEN** a visitor opens the published URL with no local state
- **THEN** the setup screen loads, bundled decks validate client-side, and a game can be started and finished

### Requirement: Bundled content

The client SHALL bundle at least two legal decklists and declare the set(s) it supports. Deck selection in the setup screen SHALL list only bundles that validate against the committed snapshot.

#### Scenario: Bundled decks are legal
- **WHEN** the setup screen lists the bundled decks
- **THEN** each listed deck passes client-side validation against the committed format snapshot
