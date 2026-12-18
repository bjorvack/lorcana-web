# Spec Delta

## Purpose

Seat control: which seats are human-driven and which are engine-driven AI, and how AI-vs-AI autoplay is presented and controlled.

## ADDED Requirements

### Requirement: Seat configuration

The client SHALL let a game be started with each seat configured as human or AI. The available AI SHALL be the engine's heuristic agent, driven inside the engine (wasm) so its decisions are identical to the native arena runner under the same seed.

#### Scenario: Human versus AI
- **WHEN** a game starts with seat 1 human and seat 2 AI
- **THEN** the AI seat acts without user input whenever the engine awaits it

#### Scenario: AI decisions match the native arena
- **WHEN** the same seed and decks are played through the client's AI seat and through the native arena runner
- **THEN** the AI makes the same choices and the games end identically

### Requirement: Autoplay

The client SHALL support both seats being AI with continuous automatic play, and SHALL provide playback controls: pause/resume, single-step, and at least two speed settings. While autoplay runs, animations SHALL not be skipped in a way that desynchronizes the event stream.

#### Scenario: Pause mid-resolution
- **WHEN** the viewer pauses during a resolution sequence
- **THEN** the board freezes at the current state and stepping resumes exactly where it stopped

#### Scenario: Step one decision
- **WHEN** the viewer steps while paused
- **THEN** exactly one decision is applied and the board animates its consequences

### Requirement: Turn pacing and indicators

The client SHALL make it always clear which seat is acting and whether a human is expected to act. AI actions SHALL be paced (minimum dwell time per action, adjustable with speed) so spectators can follow.

#### Scenario: AI thinking indicator
- **WHEN** the engine awaits an AI seat
- **THEN** that seat's identity panel shows an acting indicator and the human's controls stay locked

### Requirement: Result presentation

When a game ends the client SHALL present the winner and end reason, and for AI-vs-AI games SHALL keep the final board inspectable (history, zones) rather than discarding the state.

#### Scenario: Deck-out finish
- **WHEN** an AI-vs-AI game ends by deck-out
- **THEN** the winner and end reason are shown and the final board remains browsable
