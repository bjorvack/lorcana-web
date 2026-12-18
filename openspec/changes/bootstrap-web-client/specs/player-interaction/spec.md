# Spec Delta

## Purpose

Human input: how a player acts on the board. Every affordance is derived from the engine's enumerated legal actions — the UI never decides legality itself.

## ADDED Requirements

### Requirement: Affordances mirror enumeration exactly

The client SHALL offer an interaction only when the engine enumerated it: play/ink affordances on hand cards, quest/challenge/ability affordances on ready objects, and an end-turn control. The client SHALL NOT render any action that enumeration does not contain, and SHALL visually distinguish affordable from unaffordable options when both are legal for different reasons.

#### Scenario: Playable card
- **WHEN** enumeration contains a play action for a hand card
- **THEN** that card shows its play affordance; cards without any legal action show none

#### Scenario: Quest blocked by Reckless
- **WHEN** a ready character has Reckless and questing is not enumerated
- **THEN** no quest affordance appears on that character

### Requirement: Ink action

The client SHALL let the active player ink an inkable hand card by dragging it to the inkwell or via its ink affordance, and SHALL prevent inking again once this turn's ink is used (the action will not be enumerated). The card's identity SHALL become publicly known in both inkwell displays after the action (CR 4.2.1.1).

#### Scenario: Ink from hand
- **WHEN** the player drags an inkable card onto their inkwell
- **THEN** the card leaves the hand, the meter gains a ready droplet, and both viewers can identify it in the meter's knowledge display

#### Scenario: Second ink attempt
- **WHEN** the player already inked this turn and no additional-ink effect applies
- **THEN** no ink affordance is rendered on any hand card

### Requirement: Play with options

For hand cards with multiple legal play variants (normal cost, Shift onto a target, Bodyguard enter-exerted, sung cost), the client SHALL present exactly the enumerated variants. Shift and sing variants SHALL require the target selection the engine enumerates; submitting an unenumerated variant SHALL be impossible.

#### Scenario: Shift onto a legal character
- **WHEN** the player selects the shift play variant
- **THEN** only the enumerated shift targets are selectable and confirming submits the exact enumerated action

#### Scenario: Bodyguard entry choice
- **WHEN** a Bodyguard character can enter exerted or ready
- **THEN** both variants are offered when enumerated and the chosen one is submitted

### Requirement: Challenge targeting

The client SHALL let the player declare a challenge by dragging a ready character onto a legal opposing character/location, or by click-then-click. Before confirmation the client SHALL preview the mutual outcome: damage each participant would take and whether either would be banished. Only targets present in enumeration SHALL be selectable.

#### Scenario: Legal challenge preview
- **WHEN** the player drags a challenger onto an enumerated defender
- **THEN** a preview shows both damage amounts and banishment outcomes before the challenge is confirmed

#### Scenario: Evasive blocks the drop
- **WHEN** the dragged challenger lacks Evasive and the defender has it
- **THEN** the defender is not a valid drop target and the challenge cannot be declared

### Requirement: Resolution choice panel

For every pending decision the client SHALL render a panel presenting exactly the offered candidates of that decision type: optional accept/decline, mode(s) by index, card selections, player selections, naming, cost branches, which of the chooser's own bag abilities resolves next, ordering (bottom-to-top), or a replacement pick. Selections SHALL be constrained to the candidates; ordering SHALL map the final arrangement directly to the engine's bottom-to-top submission.

#### Scenario: Ordering request
- **WHEN** the pending decision asks the player to order cards
- **THEN** the panel lets them arrange the offered cards and submits the arrangement from bottom to top

#### Scenario: Bag ability choice
- **WHEN** the chooser has multiple of their own pending bag abilities
- **THEN** the panel lists those entries and submitting one resolves exactly that effect next

#### Scenario: Mandatory selection with no candidates
- **WHEN** a mandatory selection has no candidates
- **THEN** the engine resolves it without suspending and the panel never appears

### Requirement: Mulligan screen

The client SHALL present the opening hand on a dedicated screen where the player selects any subset and confirms (CR 2.2.2.1). Confirming with an empty selection SHALL keep the hand. The selected cards SHALL leave without their faces being shown to the opponent.

#### Scenario: Mulligan two cards
- **WHEN** the player selects two cards and confirms
- **THEN** the engine receives exactly that mulligan action and the hand is redrawn to seven

#### Scenario: Keep the hand
- **WHEN** the player confirms with nothing selected
- **THEN** the empty mulligan action is submitted

### Requirement: Input locking

The client SHALL accept player input only while the engine awaits that player's seat, and SHALL lock input during animation playback, resolution sequences, and the opponent's turn, showing whose turn it is.

#### Scenario: Locked during opponent turn
- **WHEN** the engine awaits the AI seat
- **THEN** player interactions are disabled and a turn indicator shows the AI is acting

#### Scenario: Locked during resolution
- **WHEN** effects are resolving and no choice is pending for the human seat
- **THEN** board input is locked until the next decision point
