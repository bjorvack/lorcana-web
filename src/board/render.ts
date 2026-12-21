import type { BoardViewModel, CardSummary, Meter, Token, ChallengePreview } from './board';
import type { StreamEvent } from '../engine/events';
import type { AffordanceLayer, ChallengeAffordance, EnumeratedAction } from './affordances';
import type { ChoicePanel, ChoiceOption } from './choices';
import { orderingActionFor } from './choices';
import { challengePreview } from './board';
import { VERSION_QUERY } from '../assets';
import { createArtResolver, type ArtResolver } from './art';
import './board.css';

/**
 * The diff-apply DOM renderer (design D3): the skeleton is built once,
 * and `update` reconciles the serializable view-model into it. Element
 * identity is kept for tokens and hand cards so CSS transitions (4.4)
 * can animate state changes. The hover lens (5.1) and the art loader
 * (5.2) layer on top; a missing art file is always the fallback, never
 * an error.
 */

export interface BoardRenderer {
  update(model: BoardViewModel): void;
  /**
   * Renders the affordance layer derived from the enumeration; null
   * clears every affordance (locked state). Clicks hand the exact
   * enumerated action back to the app for submission.
   */
  setAffordances(
    layer: AffordanceLayer | null,
    onAction: (action: EnumeratedAction) => void,
  ): void;
  /**
   * Plays one batch of change-feed events as board animations, in commit
   * order. Resolves when the last animation finished (input unlocks then).
   */
  playEvents(events: readonly StreamEvent[]): Promise<void>;
  /** Shows whether playback holds the input lock. */
  setLocked(locked: boolean): void;
  /** Scales the per-event animation step (dev/e2e fast-forward). */
  setAnimationStep(ms: number): void;
  /**
   * Renders the resolution choice panel (6.4) for the pending decision;
   * every option submits its exact enumerated action. Null hides it.
   * `actions` are all enumerated Choice actions (the ordering matcher
   * maps the final arrangement to its permutation).
   */
  showChoicePanel(
    panel: ChoicePanel | null,
    actions: readonly EnumeratedAction[],
    onAction: (action: EnumeratedAction) => void,
  ): void;
}

const el = (tag: string, className?: string): HTMLElement => {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  return node;
};

/** Keyword reminder text (CR summaries) for the lens. */
const KEYWORD_REMINDERS: Readonly<Record<string, string>> = {
  Evasive: 'Only characters with Evasive can challenge this character.',
  Rush: 'This character can challenge the turn they are played.',
  Reckless: 'This character quests and challenges every turn they are ready.',
  Ward: 'Opponents cannot choose this character with effects.',
  Bodyguard: 'This character can enter play exerted and must be challenged first.',
  Support: 'Questing adds this character\u2019s strength to another character.',
  Singer: 'Can be sung for a song card of the named cost.',
  Challenger: 'Gains strength while challenging.',
  Resist: 'Reduces damage taken.',
  Shift: 'Can be played onto a character sharing a name for the shift cost.',
};

/** One droplet of the inkwell meter. */
const meterDrops = (meter: Meter): string =>
  meter.drops
    .map((drop) => {
      if (drop.definitionId === null) {
        return '<span class="drop anonymous" title="Unknown ink"></span>';
      }
      return drop.exerted
        ? '<span class="drop known exerted-drop" title="Exerted ink"></span>'
        : '<span class="drop known" title="Ready ink"></span>';
    })
    .join('');

const chipsHtml = (token: Token): string => {
  const chips = token.chips
    .map((chip) => `<span class="chip" title="${chip.characteristic}">${chip.label}</span>`)
    .join('');
  return token.chipsUnknown
    ? `${chips}<span class="chip unknown" title="printed values only (modifier amounts not exposed yet)">~</span>`
    : chips;
};

const keywordBadges = (card: CardSummary, withReminders: boolean): string =>
  card.keywords
    .map((badge) => {
      const reminder = withReminders ? (KEYWORD_REMINDERS[badge.name] ?? '') : '';
      const title = reminder === '' ? '' : ` title="${reminder}"`;
      const granted = badge.granted === true ? ' granted' : '';
      const value = badge.value === undefined ? '' : ` ${badge.value}`;
      return `<span class="keyword${granted}"${title}>${badge.name}${value}</span>`;
    })
    .join('');

const statsHtml = (card: CardSummary): string =>
  [
    card.stats.strength === undefined ? null : `<span class="stat strength">${card.stats.strength}</span>`,
    card.stats.willpower === undefined ? null : `<span class="stat willpower">${card.stats.willpower}</span>`,
    card.stats.lore === undefined ? null : `<span class="stat lore">${card.stats.lore}</span>`,
  ]
    .filter((stat): stat is string => stat !== null)
    .join('');

const frameHtml = (card: CardSummary, fullText: boolean): string => `
  <span class="cost">${card.cost}</span>
  <span class="ink ${card.inks.join(' ').toLowerCase()}">${card.inks.join('/')}</span>
  <span class="name">${card.name}</span>
  <span class="type">${card.kind}</span>
  <span class="frame-stats">${statsHtml(card)}</span>
  <span class="keywords">${keywordBadges(card, fullText)}</span>
  ${
    fullText
      ? `<span class="text">${card.abilityTexts.map((text) => `<p>${text}</p>`).join('')}</span>`
      : ''
  }
`;

const tokenHtml = (token: Token): string => {
  if (token.card === null) {
    // Unknown (redacted) cards render as anonymous ink tokens (CR
    // 7.4.2.1 / 7.5.4 note): no art, no back-with-definition.
    return `
      <div class="token anonymous" data-object-id="${token.objectId}" data-instance-id="${token.topInstanceId ?? ''}">
        <span class="token-glyph">\u2726</span>
        <span class="token-state">${chipsHtml(token)}</span>
      </div>
    `;
  }
  const state = [
    token.ready ? '' : '<span class="badge exerted">exerted</span>',
    token.drying ? '<span class="badge drying">drying</span>' : '',
    token.damage > 0 ? `<span class="badge damage">${token.damage} dmg</span>` : '',
    token.stackDepth > 1 ? `<span class="badge depth">\u00d7${token.stackDepth}</span>` : '',
  ].join('');
  return `
    <div class="token ${token.kind}" data-object-id="${token.objectId}" data-instance-id="${token.topInstanceId ?? ''}" data-card-id="${token.card.definitionId}">
      <span class="token-name">${token.card.name}</span>
      <span class="token-cost">${token.card.cost}</span>
      <span class="token-stats">${statsHtml(token.card)}</span>
      <span class="token-keywords">${keywordBadges(token.card, false)}</span>
      <span class="token-state">${state}${chipsHtml(token)}</span>
    </div>
  `;
};

/** Patches one token element in place so CSS transitions see the change. */
const patchToken = (node: HTMLElement, token: Token): void => {
  const scratch = el('div');
  scratch.innerHTML = tokenHtml(token);
  const fresh = scratch.firstElementChild as HTMLElement;
  const hadArt = node.classList.contains('has-art');
  if (node.className !== fresh.className) node.className = fresh.className;
  if (hadArt) node.classList.add('has-art');
  node.dataset.objectId = fresh.dataset.objectId ?? '';
  node.dataset.instanceId = fresh.dataset.instanceId ?? '';
  node.dataset.cardId = fresh.dataset.cardId ?? '';
  if (node.innerHTML !== fresh.innerHTML) node.innerHTML = fresh.innerHTML;
};

const reconcileTokens = (row: HTMLElement, tokens: readonly Token[], keyed: Map<number, HTMLElement>): void => {
  const seen = new Set<number>();
  for (const token of tokens) {
    seen.add(token.objectId);
    let node = keyed.get(token.objectId);
    if (node === undefined) {
      node = el('div', 'token');
      patchToken(node, token);
      node.classList.add('anim-entered');
      row.append(node);
      keyed.set(token.objectId, node);
    } else {
      patchToken(node, token);
    }
  }
  for (const [objectId, node] of keyed) {
    if (!seen.has(objectId)) {
      node.remove();
      keyed.delete(objectId);
    }
  }
};

const reconcileHand = (
  container: HTMLElement,
  model: BoardViewModel,
  keyed: Map<number, HTMLElement>,
): void => {
  const seen = new Set<number>();
  for (const card of model.hand) {
    seen.add(card.instanceId);
    let node = keyed.get(card.instanceId);
    if (node === undefined) {
      node = el('div', 'hand-card');
      node.dataset.cardId = card.definition.id;
      node.dataset.instanceId = String(card.instanceId);
      node.innerHTML = frameHtml(card.summary, true);
      container.append(node);
      keyed.set(card.instanceId, node);
    }
  }
  for (const [instanceId, node] of keyed) {
    if (!seen.has(instanceId)) {
      node.remove();
      keyed.delete(instanceId);
    }
  }
};

const reconcileHistory = (container: HTMLElement, model: BoardViewModel): void => {
  container.replaceChildren(
    ...model.history.map((entry) => {
      const node = el('div', 'history-entry');
      node.textContent = entry.text;
      node.dataset.seq = String(entry.seq);
      return node;
    }),
  );
  container.scrollTop = container.scrollHeight;
};

/** Finds the token element showing a given card instance. */
const tokenForInstance = (container: HTMLElement, instanceId: number): HTMLElement | null =>
  container.querySelector<HTMLElement>(`.token[data-instance-id="${instanceId}"]`);

export function createBoardRenderer(
  container: HTMLElement,
  art: ArtResolver = createArtResolver('art/', undefined, VERSION_QUERY),
): BoardRenderer {
  container.classList.add('board');
  container.innerHTML = `
    <aside class="history" data-slot="history-panel">
      <h2>History</h2>
      <div class="history-entries" data-slot="history"></div>
    </aside>
    <div class="table">
      <section class="lore-track" data-slot="lore-track">
        <span>Lore race</span>
      </section>
      <section class="edge opponent-edge">
        <div class="hand-backs" data-slot="opponent-hand"></div>
        <div class="identity-panel" data-player="opponent">
          <span class="name" data-slot="name"></span>
          <span class="turn-indicator" data-slot="turn-indicator"></span>
          <span class="lore" data-slot="lore"></span>
          <div class="meter" data-slot="meter"></div>
          <div class="piles">
            <span class="pile deck">Deck <b data-slot="deck-count"></b></span>
            <span class="pile discard">Discard <b data-slot="discard-count"></b></span>
            <span class="pile hand">Hand <b data-slot="hand-count"></b></span>
          </div>
        </div>
      </section>
      <section class="play-row opponent-row" data-slot="opponent-row"></section>
      <section class="midline">
        <div class="lore-race" data-slot="lore-race"></div>
        <div class="strip" data-slot="strip"></div>
      </section>
      <section class="play-row viewer-row" data-slot="viewer-row"></section>
      <section class="end-turn-bar" data-slot="end-turn-bar"></section>
      <section class="edge viewer-edge">
        <div class="identity-panel" data-player="viewer">
          <span class="name" data-slot="name"></span>
          <span class="turn-indicator" data-slot="turn-indicator"></span>
          <span class="lore" data-slot="lore"></span>
          <div class="meter" data-slot="meter"></div>
          <div class="piles">
            <span class="pile deck">Deck <b data-slot="deck-count"></b></span>
            <span class="pile discard">Discard <b data-slot="discard-count"></b></span>
            <span class="pile hand">Hand <b data-slot="hand-count"></b></span>
          </div>
        </div>
        <div class="hand-fan" data-slot="viewer-hand"></div>
      </section>
    </div>
    <div class="lens" data-slot="lens" hidden></div>
    <div class="choice-panel" data-slot="choice-panel" hidden></div>
    <div class="challenge-preview" data-slot="challenge-preview" hidden></div>
  `;

  const viewerTokens = new Map<number, HTMLElement>();
  const opponentTokens = new Map<number, HTMLElement>();
  const viewerHand = new Map<number, HTMLElement>();
  let animationStepMs = 320;

  /** One animation step, scaled by the fast-forward setting. */
  const flash = async (node: HTMLElement | null, className: string): Promise<void> => {
    if (node === null) return;
    node.classList.add(className);
    await new Promise((resolve) => setTimeout(resolve, animationStepMs));
    node.classList.remove(className);
  };

  // Summaries by definition id, for the lens and the art lookups.
  const summaries = new Map<string, CardSummary>();
  const artCache = new Map<string, string | null>();
  let lastModel: BoardViewModel | undefined;

  // The affordance layer: the exact enumerated actions the UI offers.
  let affordances: AffordanceLayer | null = null;
  let onAction: (action: EnumeratedAction) => void = () => undefined;
  let armedChallenge: { challenger: number } | null = null;
  const inkDragActions = new WeakMap<HTMLElement, EnumeratedAction>();

  const affordanceButton = (label: string, className: string, action: EnumeratedAction): HTMLElement => {
    const button = document.createElement('button');
    button.className = `affordance ${className}`;
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      onAction(action);
    });
    return button;
  };

  /** Highlights the enumerated defenders of the armed challenger. */
  const markChallengeTargets = (layer: AffordanceLayer): void => {
    const targets = new Set<number>();
    if (armedChallenge !== null) {
      for (const list of layer.objectActions.values()) {
        for (const entry of list) {
          if (entry.kind === 'challenge' && entry.challenger === armedChallenge.challenger) {
            targets.add(entry.defender);
          }
        }
      }
    }
    for (const row of container.querySelectorAll<HTMLElement>('.play-row')) {
      for (const node of row.querySelectorAll<HTMLElement>('.token')) {
        const isTarget = targets.has(Number(node.dataset.objectId));
        node.classList.toggle('challenge-target', isTarget);
      }
    }
  };

  // Armed challenge targeting (6.3): clicking a highlighted defender
  // shows the mutual outcome preview; confirming submits that exact
  // enumerated challenge action.
  for (const row of container.querySelectorAll<HTMLElement>('.play-row')) {
    row.addEventListener('click', (event) => {
      if (armedChallenge === null) return;
      const target = (event.target as HTMLElement).closest<HTMLElement>('.token.challenge-target');
      if (target === null) return;
      const defender = Number(target.dataset.objectId);
      const list = affordances?.objectActions.get(armedChallenge.challenger) ?? [];
      const match = list.find(
        (entry): entry is ChallengeAffordance =>
          entry.kind === 'challenge' && entry.defender === defender,
      );
      if (match === undefined) return;
      const challengerToken = findTokenModel(armedChallenge.challenger);
      const defenderToken = findTokenModel(defender);
      if (challengerToken === undefined || defenderToken === undefined) return;
      showChallengePreview(challengerToken, defenderToken, match, () => {
        armedChallenge = null;
        if (affordances !== null) markChallengeTargets(affordances);
        onAction(match.action);
      });
    });
  }

  const previewElement = container.querySelector<HTMLElement>('[data-slot="challenge-preview"]')!;
  const showChallengePreview = (
    challenger: Token,
    defender: Token,
    challenge: ChallengeAffordance,
    onConfirm: () => void,
  ): void => {
    const preview = challengePreview(challenger, defender);
    const line = (name: string, damage: number, banished: boolean): string =>
      `<p>${name}: takes <b>${damage}</b> damage${banished ? ' and is <b>banished</b>' : ''}</p>`;
    previewElement.innerHTML = `
      <h3>Challenge</h3>
      ${line(challenger.card?.name ?? 'Challenger', preview.challengerDamage, preview.challengerBanished)}
      ${line(defender.card?.name ?? 'Defender', preview.defenderDamage, preview.defenderBanished)}
    `;
    const confirm = document.createElement('button');
    confirm.className = 'affordance confirm';
    confirm.type = 'button';
    confirm.textContent = 'Confirm challenge';
    confirm.addEventListener('click', () => {
      previewElement.hidden = true;
      onConfirm();
    });
    const cancel = document.createElement('button');
    cancel.className = 'affordance cancel';
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => {
      previewElement.hidden = true;
    });
    previewElement.append(confirm, cancel);
    previewElement.hidden = false;
  };

  const findTokenModel = (objectId: number): Token | undefined => {
    if (lastModel === undefined) return undefined;
    return [...lastModel.rows.viewer, ...lastModel.rows.opponent].find(
      (token) => token.objectId === objectId,
    );
  };

  /** Re-applies the affordance layer to the current hand and token nodes. */
  const refreshAffordances = (): void => {
    for (const node of container.querySelectorAll<HTMLElement>('.hand-card')) {
      node.querySelectorAll('button.affordance').forEach((button) => button.remove());
      node.classList.remove('inkable', 'playable');
      if (affordances === null) continue;
      const instanceId = Number(node.dataset.instanceId);
      for (const entry of affordances.handActions.get(instanceId) ?? []) {
        if (entry.kind === 'ink') {
          node.classList.add('inkable');
          node.append(affordanceButton('Ink', 'ink', entry.action));
          // Drag-to-inkwell (6.2): pointerdown on the card, release over
          // the viewer's meter submits the same enumerated action as the
          // click affordance.
          inkDragActions.set(node, entry.action);
          if (node.dataset.inkDragBound !== 'true') {
            node.dataset.inkDragBound = 'true';
            node.addEventListener('pointerdown', () => {
              if (inkDragActions.has(node)) node.classList.add('dragging');
            });
            node.addEventListener('pointerup', (event) => {
              node.classList.remove('dragging');
              const action = inkDragActions.get(node);
              if (action === undefined) return;
              const over = document.elementFromPoint(event.clientX, event.clientY);
              const meter = over?.closest('.identity-panel[data-player="viewer"] .meter');
              if (meter !== null && meter !== undefined) onAction(action);
            });
            node.addEventListener('pointercancel', () => node.classList.remove('dragging'));
          }
        } else if (entry.kind === 'play') {
          node.classList.add('playable');
          // The variant label comes from the card's declared play options:
          // the engine enumerates the normal ink-cost play as option 0 and
          // each declared option as option (i + 1) — Sing/Shift/….
          const summary = node.dataset.cardId === undefined ? undefined : summaries.get(node.dataset.cardId);
          const label =
            entry.option !== null && entry.option > 0
              ? (summary?.optionKinds[entry.option - 1] ?? 'Play')
              : 'Play';
          node.append(affordanceButton(label, 'play', entry.action));
        }
      }
    }
    for (const node of container.querySelectorAll<HTMLElement>('.play-row .token')) {
      node.querySelectorAll('button.affordance').forEach((button) => button.remove());
      if (affordances === null) continue;
      const objectId = Number(node.dataset.objectId);
      for (const entry of affordances.objectActions.get(objectId) ?? []) {
        if (entry.kind === 'quest') {
          node.append(affordanceButton('Quest', 'quest', entry.action));
        } else if (entry.kind === 'ability') {
          node.append(affordanceButton('Ability', 'ability', entry.action));
        } else if (entry.kind === 'challenge') {
          // Challenge targeting (6.3): the button arms the challenger;
          // clicking an enumerated defender submits that exact action.
          const button = document.createElement('button');
          button.className = 'affordance challenge';
          button.type = 'button';
          button.textContent = 'Challenge';
          button.addEventListener('click', (event) => {
            event.stopPropagation();
            armedChallenge = { challenger: entry.challenger };
            if (affordances !== null) markChallengeTargets(affordances);
          });
          node.append(button);
        }
      }
    }
    markChallengeTargets(affordances ?? { seat: 0, handActions: new Map(), objectActions: new Map(), canEndTurn: false });
  };

  // Whether the awaiting seat still has its once-per-turn ink available:
  // the meter then shows a ghost droplet (inkwell-meter requirement).
  let canInk = false;

  const identityPanel = (panelElement: HTMLElement, model: BoardViewModel, playerId: number): void => {
    const panel = model.players.find((candidate) => candidate.id === playerId);
    if (panel === undefined) return;
    panelElement.querySelector<HTMLElement>('[data-slot="name"]')!.textContent = panel.label;
    panelElement.querySelector<HTMLElement>('[data-slot="lore"]')!.textContent = `${panel.lore} lore`;
    panelElement.querySelector<HTMLElement>('[data-slot="deck-count"]')!.textContent = String(panel.deckCount);
    panelElement.querySelector<HTMLElement>('[data-slot="discard-count"]')!.textContent = String(panel.discardCount);
    panelElement.querySelector<HTMLElement>('[data-slot="hand-count"]')!.textContent = String(panel.handCount);
    const meterElement = panelElement.querySelector<HTMLElement>('[data-slot="meter"]')!;
    meterElement.innerHTML = meterDrops(panel.inkwell);
    // The uninked reminder: a ghost droplet on the active player's meter
    // while their once-per-turn ink is still available.
    if (canInk && panel.isActive && panel.isViewer) {
      const ghost = el('span', 'drop ghost');
      ghost.title = 'Once-per-turn ink available';
      meterElement.append(ghost);
    }
    panelElement.classList.toggle('active', panel.isActive);
  };

  /** Applies resolved art to one element; falls back silently. */
  const applyArt = async (nodes: Array<{ element: HTMLElement; slug: string; ink?: string }>): Promise<void> => {
    for (const { element, slug, ink } of nodes) {
      let url = artCache.get(`card:${slug}`);
      if (url === undefined) {
        url = await art.card(slug);
        artCache.set(`card:${slug}`, url);
      }
      if (url !== null) {
        element.style.backgroundImage = `url(${url})`;
        element.classList.add('has-art');
        continue;
      }
      if (ink === undefined || element.classList.contains('has-art')) continue;
      let frame = artCache.get(`frame:${ink}`);
      if (frame === undefined) {
        frame = await art.frame(ink);
        artCache.set(`frame:${ink}`, frame);
      }
      if (frame !== null) {
        element.style.backgroundImage = `url(${frame})`;
      }
    }
  };

  const scheduleArt = (model: BoardViewModel): void => {
    const nodes: Array<{ element: HTMLElement; slug: string; ink?: string }> = [];
    for (const card of model.hand) {
      const node = viewerHand.get(card.instanceId);
      if (node !== undefined && !node.classList.contains('has-art')) {
        nodes.push({ element: node, slug: card.definition.id, ink: card.definition.inks[0] });
      }
    }
    for (const token of [...model.rows.viewer, ...model.rows.opponent]) {
      if (token.card === null) continue;
      const node = container.querySelector<HTMLElement>(`.token[data-object-id="${token.objectId}"]`);
      if (node !== undefined && node !== null && !node.classList.contains('has-art')) {
        nodes.push({ element: node, slug: token.card.definitionId, ink: token.card.inks[0] });
      }
    }
    if (nodes.length > 0) void applyArt(nodes);
  };

  // The hover lens: a floating full frame; the board itself never changes.
  const lens = container.querySelector<HTMLElement>('[data-slot="lens"]')!;
  const showLens = (card: CardSummary, anchor: HTMLElement): void => {
    lens.innerHTML = frameHtml(card, true);
    lens.hidden = false;
    const boardRect = container.getBoundingClientRect();
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(20, Math.max(11, rect.width * 1.8));
    lens.style.width = `${width}rem`;
    const left = Math.min(rect.left - boardRect.left, boardRect.width - width * 16 - 8);
    lens.style.left = `${Math.max(4, left)}px`;
    lens.style.top = '4px';
    const lensHeight = lens.getBoundingClientRect().height;
    const maxTop = Math.max(4, boardRect.height - lensHeight - 4);
    lens.style.top = `${Math.min(maxTop, Math.max(4, rect.top - boardRect.top - 4))}px`;
  };
  const hideLens = (): void => {
    lens.hidden = true;
    lens.innerHTML = '';
  };
  // Touch has no hover: a long-press shows the lens until release, and the
  // compatibility mouse events a tap synthesises must not leave it stuck.
  let lastPointerType = 'mouse';
  let pressTimer: ReturnType<typeof setTimeout> | undefined;
  const lensTarget = (event: Event): HTMLElement | null =>
    (event.target as HTMLElement).closest<HTMLElement>('.token, .hand-card');
  const lensFor = (target: HTMLElement): void => {
    const id = target.dataset.cardId;
    if (id === undefined) return;
    const summary = summaries.get(id);
    if (summary !== undefined) showLens(summary, target);
  };
  const cancelPress = (): void => {
    if (pressTimer !== undefined) clearTimeout(pressTimer);
    pressTimer = undefined;
  };
  container.addEventListener('pointerdown', (event) => {
    lastPointerType = event.pointerType;
    if (event.pointerType === 'mouse') return;
    const target = lensTarget(event);
    cancelPress();
    if (target === null) return;
    pressTimer = setTimeout(() => lensFor(target), 400);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    container.addEventListener(type, () => {
      cancelPress();
      if (lastPointerType !== 'mouse') hideLens();
    });
  }
  container.addEventListener('contextmenu', (event) => {
    if (lastPointerType !== 'mouse' && lensTarget(event) !== null) event.preventDefault();
  });
  container.addEventListener('mouseover', (event) => {
    if (lastPointerType !== 'mouse') return;
    const target = lensTarget(event);
    if (target !== null) lensFor(target);
  });
  container.addEventListener('mouseout', (event) => {
    if (lastPointerType !== 'mouse') return;
    if (lensTarget(event) !== null) hideLens();
  });

  return {
    update(model: BoardViewModel): void {
      lastModel = model;
      summaries.clear();
      for (const card of model.hand) summaries.set(card.definition.id, card.summary);
      for (const token of [...model.rows.viewer, ...model.rows.opponent]) {
        if (token.card !== null) summaries.set(token.card.definitionId, token.card);
      }

      const opponent = model.players.find((panel) => !panel.isViewer);
      const viewer = model.players.find((panel) => panel.isViewer);
      const viewerPanelElement = container.querySelector<HTMLElement>('.identity-panel[data-player="viewer"]')!;
      const opponentPanelElement = container.querySelector<HTMLElement>('.identity-panel[data-player="opponent"]')!;
      if (viewer !== undefined) identityPanel(viewerPanelElement, model, viewer.id);
      if (opponent !== undefined) identityPanel(opponentPanelElement, model, opponent.id);

      container.querySelector<HTMLElement>('[data-slot="opponent-hand"]')!.textContent =
        '\ud83c\udca0'.repeat(model.opponentHandCount);
      reconcileHand(container.querySelector<HTMLElement>('[data-slot="viewer-hand"]')!, model, viewerHand);
      reconcileTokens(
        container.querySelector<HTMLElement>('[data-slot="viewer-row"]')!,
        model.rows.viewer,
        viewerTokens,
      );
      reconcileTokens(
        container.querySelector<HTMLElement>('[data-slot="opponent-row"]')!,
        model.rows.opponent,
        opponentTokens,
      );

      const race = container.querySelector<HTMLElement>('[data-slot="lore-race"]')!;
      race.replaceChildren(
        ...model.players.map((panel) => {
          const marker = el('span', `lore-marker seat-${panel.id}`);
          marker.textContent = `${panel.label}: ${panel.lore}/20`;
          return marker;
        }),
      );

      const strip = container.querySelector<HTMLElement>('[data-slot="strip"]')!;
      strip.replaceChildren(
        ...model.strip.map((chip) => {
          const node = el('span', 'strip-chip');
          node.textContent = chip.sourceDefinitionId ?? 'pending effect';
          return node;
        }),
      );

      const indicator = (playerId: number): string =>
        model.turn.activePlayer === playerId
          ? `${model.turn.phase} \u00b7 turn ${model.turn.number}`
          : '';
      viewerPanelElement.querySelector<HTMLElement>('[data-slot="turn-indicator"]')!.textContent =
        viewer === undefined ? '' : indicator(viewer.id);
      opponentPanelElement.querySelector<HTMLElement>('[data-slot="turn-indicator"]')!.textContent =
        opponent === undefined ? '' : indicator(opponent.id);

      reconcileHistory(container.querySelector<HTMLElement>('[data-slot="history"]')!, model);
      hideLens();
      refreshAffordances();
      scheduleArt(model);
      // A stale preview must not survive a state change.
      previewElement.hidden = true;
    },

    setLocked(locked: boolean): void {
      container.classList.toggle('locked', locked);
    },

    setAnimationStep(ms: number): void {
      animationStepMs = Math.max(0, ms);
    },

    showChoicePanel(panel, choiceActions, actionHandler): void {
      const modal = container.querySelector<HTMLElement>('[data-slot="choice-panel"]')!;
      if (panel === null) {
        modal.hidden = true;
        modal.replaceChildren();
        return;
      }
      modal.replaceChildren();
      const heading = el('h3', 'choice-heading');
      heading.textContent = 'Pending effect — choose';
      modal.append(heading);

      const optionButton = (option: ChoiceOption): HTMLElement => {
        const button = document.createElement('button');
        button.className = 'affordance choice-option';
        button.type = 'button';
        button.textContent = option.label;
        button.addEventListener('click', () => {
          modal.hidden = true;
          actionHandler(option.action);
        });
        return button;
      };

      if (panel.kind === 'ordering') {
        // Drag-to-arrange (design D7); the final arrangement maps 1:1 to
        // the enumerated permutation, submitted bottom to top.
        const note = el('p', 'choice-note');
        note.textContent = 'Arrange bottom to top — the last card ends on top.';
        const list = el('div', 'ordering-list');
        let dragged: HTMLElement | null = null;
        for (const [index, id] of panel.cards.entries()) {
          const item = el('div', 'ordering-item');
          item.textContent = panel.labels[index] ?? `Card #${id}`;
          item.dataset.cardId = String(id);
          item.addEventListener('pointerdown', (event) => {
            dragged = item;
            item.setPointerCapture(event.pointerId);
            item.classList.add('dragging-item');
          });
          item.addEventListener('pointermove', (event) => {
            if (dragged !== item) return;
            const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('.ordering-item');
            if (over === null || over === undefined || over === item) return;
            const rect = over.getBoundingClientRect();
            const before = event.clientY < rect.top + rect.height / 2;
            over.parentNode?.insertBefore(item, before ? over : over.nextSibling);
          });
          item.addEventListener('pointerup', () => {
            dragged = null;
            item.classList.remove('dragging-item');
          });
          list.append(item);
        }
        const confirm = document.createElement('button');
        confirm.className = 'affordance confirm';
        confirm.type = 'button';
        confirm.textContent = 'Confirm order';
        confirm.addEventListener('click', () => {
          const arrangement = Array.from(list.querySelectorAll<HTMLElement>('.ordering-item')).map(
            (item) => Number(item.dataset.cardId),
          );
          const match = orderingActionFor(arrangement, choiceActions);
          if (match !== undefined) {
            modal.hidden = true;
            actionHandler(match);
          }
        });
        modal.append(note, list, confirm);
      } else {
        const list = el('div', 'choice-options');
        for (const option of panel.options) list.append(optionButton(option));
        modal.append(list);
      }
      modal.hidden = false;
    },

    setAffordances(layer, actionHandler): void {
      affordances = layer;
      onAction = actionHandler;
      armedChallenge = null;
      canInk =
        layer !== null &&
        [...layer.handActions.values()].some((list) =>
          list.some((entry) => entry.kind === 'ink'),
        );
      const endTurnBar = container.querySelector<HTMLElement>('[data-slot="end-turn-bar"]')!;
      endTurnBar.replaceChildren();
      if (layer?.endTurnAction !== undefined) {
        endTurnBar.append(affordanceButton('End turn', 'end-turn', layer.endTurnAction));
      }
      // The meters depend on canInk (ghost droplet): re-render them.
      if (lastModel !== undefined) {
        for (const panel of lastModel.players) {
          const selector = panel.isViewer
            ? '.identity-panel[data-player="viewer"]'
            : '.identity-panel[data-player="opponent"]';
          const panelElement = container.querySelector<HTMLElement>(selector);
          if (panelElement !== null) identityPanel(panelElement, lastModel, panel.id);
        }
      }
      refreshAffordances();
    },

    async playEvents(events: readonly StreamEvent[]): Promise<void> {
      for (const event of events) {
        const payload = (event.payload ?? {}) as {
          id?: number;
          after?: { location?: { zone?: string } };
          player?: number;
          affected_cards?: readonly number[];
          affected_players?: readonly number[];
        };
        const affectedCard = payload.affected_cards?.[0];
        switch (event.kind) {
          // Engine event kinds (event-tail mode).
          case 'InkedCard':
            await flash(container.querySelector<HTMLElement>('.meter'), 'anim-pulse');
            break;
          case 'PlayedCard':
            if (affectedCard === undefined) break;
            await flash(tokenForInstance(container, affectedCard), 'anim-played');
            break;
          case 'DamageDealt':
            if (affectedCard === undefined) break;
            await flash(tokenForInstance(container, affectedCard), 'anim-damage');
            break;
          case 'LoreGained':
          case 'LoreLost':
            await flash(
              container.querySelector<HTMLElement>(
                `.lore-marker.seat-${payload.affected_players?.[0] ?? ''}`,
              ),
              'anim-pulse',
            );
            break;
          case 'CardDrawn':
          case 'CardRevealed':
            if (affectedCard === undefined) break;
            await flash(viewerHand.get(affectedCard) ?? null, 'anim-reveal');
            break;
          case 'ObjectExerted':
          case 'ObjectReadied':
            if (affectedCard === undefined) break;
            await flash(tokenForInstance(container, affectedCard), 'anim-damage');
            break;
          // View-diff kinds (fallback mode before the event tail landed).
          case 'lore-changed': {
            await flash(
              container.querySelector<HTMLElement>(
                `.lore-marker.seat-${payload.player ?? ''}`,
              ),
              'anim-pulse',
            );
            break;
          }
          case 'instance-moved':
          case 'instance-added': {
            const zone = payload.after?.location?.zone;
            if (payload.id === undefined) break;
            if (zone === 'Play') {
              await flash(tokenForInstance(container, payload.id), 'anim-played');
            } else if (zone === 'Inkwell') {
              await flash(container.querySelector<HTMLElement>('.meter'), 'anim-pulse');
            } else if (zone === 'Hand') {
              const card = viewerHand.get(payload.id) ?? null;
              await flash(card, 'anim-reveal');
            }
            break;
          }
          case 'instance-updated': {
            if (payload.id === undefined) break;
            await flash(tokenForInstance(container, payload.id), 'anim-damage');
            break;
          }
          default:
            break;
        }
      }
    },
  };
}
