# Spec Delta

## Purpose

The visual board: how a game is presented in a webview, using a web-native layout rather than the physical card layout. Covers perspective, zones, card/token visuals, the inkwell meter, the lore race track, the resolution strip, and history.

## ADDED Requirements

### Requirement: Bottom-perspective layout

The client SHALL render the viewer's seat at the bottom of the board and the opponent at the top, with each player's play row adjacent to the midline and their private zones on their own edge. Spectated games SHALL default to one named seat's perspective.

#### Scenario: Player perspective
- **WHEN** a human player views a game in which they own seat 2
- **THEN** seat 2's hand, inkwell, deck, and identity panel render at the bottom

#### Scenario: Spectator perspective
- **WHEN** a viewer watches an AI-vs-AI game
- **THEN** the board renders from the default spectator seat with that seat's view restrictions

### Requirement: Board zones

The board SHALL present, in a stable layout: the opponent's hand (backs, top edge), both play rows, the resolution strip on the midline, the viewer's hand (bottom), each player's inkwell meter, deck stacks with counts, discard piles, and identity panels carrying the player names and turn/phase indicator.

#### Scenario: First render
- **WHEN** a session starts and the opening hand is dealt
- **THEN** all zones are visible with correct counts from the seat view

### Requirement: Hand cards render full frames

Hand cards SHALL render as full card frames carrying cost, ink identity, name, card type, ability text, and (for characters) strength/willpower/lore.

#### Scenario: Opening hand
- **WHEN** the viewer looks at a hand card
- **THEN** cost, ink, name, type, text, and character stats are all readable on the frame

### Requirement: Board objects render as tokens

Board objects SHALL render as compact tokens (portrait-style for characters, distinct shapes for actions/items in transit) carrying effective strength, willpower, lore value, damage counters, ready/exerted and drying state, and stack depth.

#### Scenario: Character token reflects state
- **WHEN** a character is exerted, dried, damaged, and shifted onto
- **THEN** its token shows the exerted/drying indicators, a damage counter, and stack depth, with effective stats on the stat badges

### Requirement: Hover lens

Hovering or long-pressing any card or token SHALL show the full card frame as a lens without changing the board.

#### Scenario: Hover lens
- **WHEN** the viewer hovers a board token
- **THEN** the full card frame appears with complete rules text and does not alter the board

### Requirement: Keyword and modifier display

The client SHALL show a compact badge for each keyword family a board token or hand card has (e.g. Evasive, Reckless, Rush, Ward, Bodyguard, Challenger, Resist), with the full reminder text available in the lens or tooltip. Granted (temporary) keywords SHALL be visually distinct from printed ones. Stat or cost deltas from modifiers SHALL be shown as a signed chip next to the affected value, with the contributing sources listed in the lens.

#### Scenario: Buffed character
- **WHEN** a character with 2 printed strength is modified to 4
- **THEN** the token shows 4 with a "+2" chip, and the lens names the modifier's source

#### Scenario: Shift is a play option, not a badge
- **WHEN** a hand card with Shift could be played onto a legal target
- **THEN** the play affordance offers the shift variant with target selection rather than a passive keyword badge

### Requirement: Inkwell meter

Each player's inkwell SHALL render as a meter showing ready ink and total ink as distinct droplets, publicly identical for all viewers. While the active player has not yet inked this turn, the client SHALL surface a visible ink affordance (ghost droplet on the meter and ink affordances on inkable hand cards).

#### Scenario: Spent ink is visible
- **WHEN** a player pays 3 ink for a card
- **THEN** 3 droplets flip to the exerted state on the meter for both viewers

#### Scenario: Uninked reminder
- **WHEN** the active player still has their once-per-turn ink available
- **THEN** the meter shows the ghost droplet and inkable hand cards show the ink affordance

### Requirement: Lore race track

The client SHALL render a shared lore track showing both players' totals progressing to 20, updated from the seat view. When a player wins, the client SHALL present the result (winner and end reason) prominently.

#### Scenario: Quest updates the race
- **WHEN** a character quests for 2 lore
- **THEN** that player's marker advances on the shared track for both viewers

#### Scenario: Game end
- **WHEN** the engine records a result
- **THEN** the board shows the winner and whether the game ended by lore or deck-out

### Requirement: Resolution strip

The client SHALL render the bag as an ordered strip of pending-effect chips on the midline, identical for all viewers, with the resolving or deciding entry highlighted.

#### Scenario: Triggers queue visibly
- **WHEN** two triggered abilities are added to the bag
- **THEN** two ordered chips appear, showing their source cards

### Requirement: History panel

The client SHALL provide a scrollable history of committed events (plays, quests, challenges, banishments, lore gains, reveals), newest last, rendered from the event stream.

#### Scenario: Scroll back
- **WHEN** the viewer scrolls the history panel
- **THEN** past events from earlier turns are readable with their actors and outcomes

### Requirement: Responsive degradation

On narrow viewports the client SHALL preserve gameplay-critical information, collapsing non-critical panels first (history, discard browser), reflowing the inkwell as a horizontal row, and keeping the hand, board rows, inkwell meter, lore track, and resolution strip usable.

#### Scenario: Phone-width viewport
- **WHEN** the board is viewed at a phone-width viewport
- **THEN** the hand remains interactive, the meter and lore track remain readable, and history collapses to an icon
