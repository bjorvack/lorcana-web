# Spec Delta

## Purpose

The client-side game session: how the UI starts, drives, observes, and ends a game through the engine's wasm facade. Every other capability consumes this one.

## ADDED Requirements

### Requirement: Session setup

The client SHALL create a game session from a seed, two seat specifications (player id + decklist + declared inks), and a card catalog loaded from the exported catalog. Setup SHALL fail loudly (with the engine's error surfaced to the UI) when a decklist references an unknown definition, a definition has unencoded abilities, or the engine rejects setup. Before a session starts, the client SHALL be able to validate a decklist against the committed format snapshot entirely client-side.

#### Scenario: Setup with valid bundled decks
- **WHEN** the user starts a game with seed `0` and two bundled legal decklists
- **THEN** a session exists and the first awaiting seat is reported

#### Scenario: Setup with an illegal deck
- **WHEN** a seat's decklist fails format validation (copy limit, ink colors)
- **THEN** the session is not created and the legality diagnostics are shown

### Requirement: Decision polling

The client SHALL at any time be able to determine which seat must act next, or that the game has ended. The awaiting seat SHALL be exactly the seat the engine waits on, whether that is a mulligan decision, a pending resolution choice, or the active player's main-phase command.

#### Scenario: Poll during resolution
- **WHEN** a triggered ability is pending and the chooser must pick
- **THEN** polling reports the chooser's seat and the pending decision

#### Scenario: Poll after game end
- **WHEN** the engine has recorded a result
- **THEN** polling reports the game has ended and exposes the winner and end reason

### Requirement: Legal action surface

For the awaiting seat, the client SHALL obtain the complete set of legal actions from the engine and SHALL treat that set as the only possible inputs. Submitting an action SHALL either advance the game or be rejected without any state change (CR 1.7.6). The client SHALL NOT construct actions the engine did not enumerate.

#### Scenario: Submit an enumerated action
- **WHEN** the client submits an action returned by enumeration
- **THEN** the engine applies it and the awaiting seat updates

#### Scenario: Submit a fabricated action
- **WHEN** the client submits an action that is not currently enumerated (e.g. EndTurn during a mulligan)
- **THEN** the submission is rejected, no state changes, and the UI surfaces the rejection

### Requirement: Per-seat view

The client SHALL obtain a redacted view of the game state for a chosen seat and SHALL render from that view only. The view SHALL carry players, turn/phase, lore totals, card instances with zone and visibility, in-play objects with ready/drying/damage/stack state, active modifiers, and (via the facade contract) effective characteristics and keywords needed to render current values.

#### Scenario: View drives render
- **WHEN** the client renders or re-renders the board
- **THEN** every displayed value is derived from the seat's view and the loaded catalog

### Requirement: Event stream

The client SHALL be able to read the events committed since a previously seen point, in order, with cause, affected cards/players, origin and destination zones, and payment provenance. The client SHALL use the stream to animate actions and to keep rendered knowledge in sync (reveals, zone moves, damage).

#### Scenario: Animate a submitted action
- **WHEN** an action is applied and new events exist
- **THEN** the client plays them in order as board animations

#### Scenario: Replay knowledge
- **WHEN** an event records a reveal of a hidden card
- **THEN** the affected seat's rendered knowledge changes accordingly

### Requirement: Engine facade contract

The client SHALL declare the exact engine facade surface it consumes (session setup, view, enumeration, submission, event tail, bag and pending-choice views, effective characteristics, agent stepping) and pin the engine commit that provides it. Building the client SHALL fail if the pinned engine build does not expose the declared surface.

#### Scenario: Pinned engine satisfies the contract
- **WHEN** CI builds the client against the pinned engine commit
- **THEN** the wasm facade exposes every declared method and the build succeeds

#### Scenario: Engine lacks a declared method
- **WHEN** the pinned engine build predates a declared facade addition
- **THEN** the client build fails with the missing surface named
