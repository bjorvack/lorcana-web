# Spec Delta

## Purpose

Information fidelity: exactly what each seat may see in each zone, following the official Comprehensive Rules 2.3.0 zone rules (CR 7.1–7.7). The client must never leak private information and must never hide information a player legitimately holds.

## ADDED Requirements

### Requirement: Public zones are fully rendered

The client SHALL render the full contents of public zones identically to every viewer: cards in play (faces, statuses, damage), discard piles (browsable, faces at all times), and the bag (all pending triggered abilities, in order). Counting a zone SHALL always be possible.

#### Scenario: Opponent inspects discard
- **WHEN** a viewer opens the opponent's discard pile
- **THEN** every card's face is shown, matching the physical rule that discards stay face up (CR 7.6.2)

#### Scenario: Bag is public
- **WHEN** triggered abilities are waiting to resolve
- **THEN** both players see the same ordered list of pending effects (CR 7.1.2.1)

### Requirement: Hand visibility

The client SHALL show the owning seat the faces of their own hand (CR 7.3.2). It SHALL show other seats only the count of cards in that hand, never faces or partial information.

#### Scenario: Opponent's hand
- **WHEN** rendering the opponent's hand
- **THEN** face-down card backs and a count are shown, no definition data

### Requirement: Deck is count-only for everyone

The client SHALL render every deck as a card back plus count. It SHALL NOT render deck faces or deck order to any seat, including the owner (CR 7.2.2), even if the engine's view would supply the owner's deck faces. A deck-top reveal during an effect SHALL be shown only while the effect grants that knowledge.

#### Scenario: Own deck never shows order
- **WHEN** the owner looks at their own deck
- **THEN** they see a count and card backs, never a face or the order

#### Scenario: Deck-top look during an effect
- **WHEN** an effect lets a player look at the top cards of their deck
- **THEN** those cards are visible to that player while the choice is open and are not retained in the render afterwards unless the rules keep them known

### Requirement: Inkwell meter is public

Each inkwell SHALL render its total card count and ready/exerted split as droplets, publicly and identically for all viewers (CR 7.5.4: status cannot be hidden). While the active player has not yet inked this turn, the client SHALL surface a visible ink affordance (ghost droplet on the meter and ink affordances on inkable hand cards).

#### Scenario: Spent ink is visible
- **WHEN** a player pays 3 ink for a card
- **THEN** 3 droplets flip to the exerted state on the meter for both viewers

#### Scenario: Uninked reminder
- **WHEN** the active player still has their once-per-turn ink available
- **THEN** the meter shows the ghost droplet and inkable hand cards show the ink affordance

### Requirement: Inkwell identities follow knowledge tiers

For card identities the client SHALL follow the knowledge tiers: turn-action inked cards are known to every viewer (CR 4.2.1.1); cards an effect inked from the owner's hand are known to the owner only (CR 4.2.3.2); cards an effect inked from another zone are known to a viewer only if that card was visible to them in its source zone (CR 7.5.6).

#### Scenario: Hand-inked card is public knowledge
- **WHEN** the active player inks a card from their hand via the turn action
- **THEN** both players' inkwell displays identify that card

#### Scenario: Effect-inked from hand is owner-only knowledge
- **WHEN** an effect puts a card from the owner's hand into their inkwell without revealing it
- **THEN** the owner's inkwell display identifies it and the opponent's shows an anonymous token

#### Scenario: Effect-inked from the deck is unknown to all
- **WHEN** an effect puts a deck card into an inkwell
- **THEN** every viewer, including the owner, sees an anonymous ink token

### Requirement: Knowledge grows only through effects

No viewer's inkwell knowledge SHALL change except through an effect that reveals or looks (CR 7.1.4). Unknown cards SHALL render as anonymous ink tokens, never as card backs of a known definition, and faces SHALL appear only where the seat's view carries the definition.

#### Scenario: Look effect grants candidates
- **WHEN** an effect lets a player look at cards in their inkwell for a specific card
- **THEN** that player sees the offered candidates while the choice is open and no viewer learns anything without such an effect

### Requirement: No free look at the inkwell

The client SHALL NOT provide any way to inspect an inkwell card's face outside an effect that grants it (CR 7.5.4 forbids looking at inkwell cards at any time, even one's own).

#### Scenario: No peeking
- **WHEN** a viewer clicks their own anonymous ink tokens
- **THEN** nothing is revealed

### Requirement: Reveals update knowledge exactly

When an effect reveals a card or lets a player look at a private zone, the client SHALL update the rendered knowledge of exactly the seats entitled by that effect, driven by the event stream and the seat view — never by client-side guessing.

#### Scenario: A look effect grants temporary knowledge
- **WHEN** an effect lets a player look at cards in their inkwell for a specific card
- **THEN** that player sees the offered candidates for the duration of the choice and their knowledge updates only for cards actually seen

#### Scenario: Public replay of knowledge
- **WHEN** a spectator replays the game from the event log
- **THEN** every seat's rendered knowledge state is reproducible from events and views alone
