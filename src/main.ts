import './style.css';
import { AnimationQueue } from './engine/events';
import { GameHost, type HostState, type SeatControl } from './engine/host';
import { GameSession } from './engine/session';
import { versioned } from './assets';
import { buildBoard, type BoardViewModel } from './board/board';
import { createBoardRenderer } from './board/render';
import { indexCatalog } from './board/types';
import { buildAffordances, type EnumeratedAction } from './board/affordances';
import { buildChoicePanel } from './board/choices';
import { parseDecklist, seatFrom, BUNDLED_DECKS, type Decklist } from './decks';

const app = document.querySelector<HTMLDivElement>('#app');

const isMulligan = (action: EnumeratedAction): boolean =>
  (action as { Mulligan?: unknown }).Mulligan !== undefined;

const isChoice = (action: EnumeratedAction): boolean =>
  (action as { Choice?: unknown }).Choice !== undefined;

const mulliganCards = (action: EnumeratedAction): readonly number[] => {
  const payload = (action as { Mulligan?: { cards?: number[] } }).Mulligan;
  return payload?.cards ?? [];
};

async function fetchText(url: string): Promise<string> {
  const response = await fetch(versioned(url));
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return response.text();
}

/**
 * The setup screen: bundled decklists per seat, validated client-side
 * against the committed snapshot before a game can start (engine-session
 * spec: setup fails loudly with the engine's diagnostics).
 */
async function setup(): Promise<void> {
  if (!app) return;

  const [catalog, snapshot, ...deckPayloads] = await Promise.all([
    fetchText('catalog/set1.json'),
    fetchText('formats/infinity.ron'),
    ...BUNDLED_DECKS.map((path) => fetchText(path)),
  ]);
  const definitions = JSON.parse(catalog) as unknown[];
  const decks = deckPayloads.map(parseDecklist);

  const seatPickers = [1, 2].map((player) => {
    const label = document.createElement('label');
    label.textContent = `Seat ${player}`;
    const select = document.createElement('select');
    select.dataset.seat = String(player);
    for (const [index, deck] of decks.entries()) {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = deck.name;
      select.append(option);
    }
    label.append(select);

    const controlSelect = document.createElement('select');
    controlSelect.dataset.control = String(player);
    for (const [value, name] of [
      ['human', 'Human'],
      ['ai', 'AI (heuristic)'],
      ['ai-trained', 'AI (trained model)'],
    ] as const) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = name;
      controlSelect.append(option);
    }
    label.append(controlSelect);
    return label;
  });

  const diagnostics = document.createElement('pre');
  diagnostics.className = 'diagnostics';
  const start = document.createElement('button');
  start.textContent = 'Start game';
  start.disabled = true;

  const selected = (): [Decklist, Decklist] => {
    const first = Number(seatPickers[0]?.querySelector('select')?.value ?? 0);
    const second = Number(seatPickers[1]?.querySelector('select')?.value ?? 0);
    return [decks[first] as Decklist, decks[second] as Decklist];
  };

  const seatControls = (): SeatControl[] => {
    const first = document.querySelector<HTMLSelectElement>('select[data-control="1"]')?.value;
    const second = document.querySelector<HTMLSelectElement>('select[data-control="2"]')?.value;
    const normalize = (value: string | undefined): 'human' | 'ai' | 'ai-trained' =>
      value === 'ai-trained' ? 'ai-trained' : value === 'ai' ? 'ai' : 'human';
    return [normalize(first), normalize(second)];
  };

  const validate = async (): Promise<void> => {
    const [first, second] = selected();
    diagnostics.textContent = 'validating…';
    try {
      await GameSession.validateDecks(
        [seatFrom(first, 1), seatFrom(second, 2)],
        definitions,
        snapshot,
      );
      diagnostics.textContent = `${first.name} + ${second.name}: legal in ${first.format}`;
      start.disabled = false;
    } catch (error) {
      diagnostics.textContent = error instanceof Error ? error.message : String(error);
      start.disabled = true;
    }
  };
  for (const picker of seatPickers) {
    picker.querySelector('select')?.addEventListener('change', () => void validate());
  }

  start.addEventListener('click', () => {
    const [first, second] = selected();
    const [control1 = 'human', control2 = 'human'] = seatControls();
    void startGame(
      definitions,
      snapshot,
      seatFrom(first, 1),
      seatFrom(second, 2),
      { 1: control1, 2: control2 },
    );
  });
  const screen = document.createElement('main');
  screen.className = 'setup';
  const heading = document.createElement('h1');
  heading.textContent = 'Lorcana';
  const intro = document.createElement('p');
  intro.textContent = 'Pick the two decklists. Both are validated against the committed format snapshot.';
  screen.append(heading, intro, ...seatPickers, diagnostics, start);
  app.replaceChildren(screen);
  void validate();
}

/** Starts the session and renders the live board (host-driven). */
async function startGame(
  definitions: unknown[],
  snapshot: string,
  seat1: ReturnType<typeof seatFrom>,
  seat2: ReturnType<typeof seatFrom>,
  controls: Record<number, SeatControl>,
): Promise<void> {
  if (!app) return;
  void snapshot;
  const viewer = 1;
  const session = await GameSession.create(0, [seat1, seat2], definitions);

  const status = document.createElement('div');
  status.className = 'host-status';
  const autoplayBar = document.createElement('div');
  autoplayBar.className = 'autoplay-controls';
  const boardHost = document.createElement('div');
  boardHost.className = 'board-host';
  app.replaceChildren(status, autoplayBar, boardHost);

  // The trained model is a lazy, optional download (~10.6 MB gzipped):
  // fetched only when a seat is configured for it, with a visible
  // progress indicator (the trained change's accepted trade-off).
  const needsTrainedModel = Object.values(controls).some((c) => c === 'ai-trained');
  let trainedWeights: Uint8Array | undefined;
  if (needsTrainedModel) {
    status.textContent = 'Fetching the trained model…';
    const response = await fetch(versioned('models/trained.bpk'));
    if (!response.ok) throw new Error(`models/trained.bpk: ${response.status}`);
    const total = Number(response.headers.get('content-length') ?? 0);
    if (response.body !== null && total > 0) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        status.textContent =
          `Fetching the trained model… ${(loaded / 1_048_576).toFixed(1)} /` +
          ` ${(total / 1_048_576).toFixed(1)} MB`;
      }
      const merged = new Uint8Array(loaded);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      trainedWeights = merged;
    } else {
      trainedWeights = new Uint8Array(await response.arrayBuffer());
    }
    status.textContent = 'Trained model loaded.';
  }

  const host = new GameHost(session, controls, viewer, new AnimationQueue(), trainedWeights);

  const renderer = createBoardRenderer(boardHost);
  const catalog = indexCatalog(definitions as never);
  let mulliganOverlay: HTMLElement | null = null;
  const historyLog: { seq: number; kind: string; text: string }[] = [];

  const refresh = async (): Promise<BoardViewModel> => {
    const view = (await session.viewFor(viewer)) as never;
    // The resolution strip renders the public bag (CR 7.1.2.1) from the
    // pending view the facade addition provides.
    const pending = await session.pendingView();
    const bag = (pending?.bag ?? []).map((entry) => ({
      effectId: String(entry.effect_id),
      sourceDefinitionId: entry.name ?? null,
    }));
    const model = buildBoard(view, catalog, viewer, {
      bag,
      events: historyLog.map((entry) => ({ ...entry })),
    });
    renderer.update(model);
    return model;
  };

  const closeMulligan = (): void => {
    mulliganOverlay?.remove();
    mulliganOverlay = null;
  };

  const submit = async (action: EnumeratedAction): Promise<void> => {
    closeMulligan();
    renderer.setAffordances(null, () => undefined);
    renderer.setLocked(true);
    try {
      await host.submit(action);
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
      renderer.setLocked(false);
    }
  };

  /**
   * The mulligan screen (6.5): the viewer picks any subset of their hand
   * and confirms; an empty selection keeps the hand. The submitted action
   * is always one the engine enumerated. Another seat's mulligan shows
   * only a keep control — their hand is not visible from the viewer's
   * seat (visibility-rules spec).
   */
  const showMulligan = (model: BoardViewModel, actions: EnumeratedAction[], seat: number): void => {
    closeMulligan();
    const overlay = document.createElement('div');
    overlay.className = 'mulligan';
    const heading = document.createElement('h2');
    heading.textContent = `Seat ${seat} — mulligan`;
    const hint = document.createElement('p');
    const ownHand = seat === viewer;
    hint.textContent = ownHand
      ? 'Select cards to send back, or keep your hand.'
      : 'This hand is not visible from your seat.';
    overlay.append(heading, hint);

    const selected = new Set<number>();
    if (ownHand) {
      const handRow = document.createElement('div');
      handRow.className = 'mulligan-hand';
      for (const card of model.hand) {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'mulligan-card';
        node.textContent = `${card.summary.name} (${card.summary.cost})`;
        node.addEventListener('click', () => {
          const id = card.instanceId;
          if (selected.has(id)) {
            selected.delete(id);
            node.classList.remove('selected');
          } else {
            selected.add(id);
            node.classList.add('selected');
          }
          confirm.textContent = selected.size === 0 ? 'Keep hand' : `Mulligan ${selected.size} card(s)`;
        });
        handRow.append(node);
      }
      overlay.append(handRow);
    }

    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'affordance confirm';
    confirm.textContent = ownHand ? 'Keep hand' : 'Keep hand (hidden)';
    confirm.addEventListener('click', () => {
      const wanted = [...selected].sort((a, b) => a - b);
      const match = actions.find(
        (action) =>
          mulliganCards(action).length === wanted.length &&
          mulliganCards(action)
            .slice()
            .sort((a, b) => a - b)
            .every((id, index) => id === wanted[index]),
      );
      if (match !== undefined) void submit(match);
    });
    overlay.append(confirm);
    app!.append(overlay);
    mulliganOverlay = overlay;
  };

  // Playback (4.4): drain the animation queue, refresh to the resulting
  // state, play the events, and only then release the input lock. The
  // same events feed the history panel (newest last).
  const drainAndPlay = async (): Promise<BoardViewModel> => {
    const events = host.queue.drain();
    const model = await refresh();
    if (events.length === 0) return model;
    for (const event of events) {
      const participants =
        ((event.payload as { affected_cards?: number[] }).affected_cards ?? []).join(', ') ||
        ((event.payload as { affected_players?: number[] }).affected_players ?? []).join(', ');
      historyLog.push({ seq: event.seq, kind: event.kind, text: `#${event.seq} ${event.kind}${participants ? ` — ${participants}` : ''}` });
    }
    renderer.setLocked(true);
    try {
      await renderer.playEvents(events);
    } finally {
      renderer.setLocked(false);
    }
    return model;
  };

  const describe = (state: HostState): string => {
    switch (state.phase) {
      case 'awaiting-input':
        return controls[state.seat] !== 'human'
          ? `Seat ${state.seat} (AI) to act`
          : `Seat ${state.seat} to act`;
      case 'acting':
        return `Seat ${state.seat} is acting…`;
      case 'ended': {
        const winner =
          state.result.winner === viewer ? 'You win' : `Seat ${state.result.winner} wins`;
        return `${winner} — ${state.result.reason}`;
      }
      case 'failed':
        return `Something went wrong: ${state.error.message}`;
      default:
        return '…';
    }
  };

  // The transition handler coalesces bursts: the AI loop can outpace the
  // UI, so a single pump drains to the latest state instead of stacking
  // one concurrent handler per transition.
  let handling = false;
  let dirty = false;
  let lastState: HostState | undefined;
  const handle = (state: HostState): void => {
    lastState = state;
    status.textContent = describe(state);
    if (state.phase === 'ended') {
      // The result stays visible; the final board remains browsable (7.3).
      const banner = document.createElement('div');
      banner.className = 'result-banner';
      banner.textContent = describe(state);
      boardHost.append(banner);
    }
    dirty = true;
    void pump();
  };

  const pump = async (): Promise<void> => {
    if (handling) return;
    handling = true;
    try {
      while (dirty) {
        dirty = false;
        const state = lastState;
        if (state === undefined) continue;
        const model = await drainAndPlay();

        if (state.phase !== 'awaiting-input') {
          closeMulligan();
          renderer.showChoicePanel(null, [], () => undefined);
          // Locked during resolution and other seats' turns (6.1); the
          // ended board unlocks for browsing (7.3).
          renderer.setAffordances(null, () => undefined);
          renderer.setLocked(state.phase !== 'ended');
          continue;
        }

        const legal = (await session.enumerate()) as EnumeratedAction[];
        const view = (await session.viewFor(state.seat)) as never;
        const layer = buildAffordances(legal, view, state.seat);
        const mulliganActions = legal.filter(isMulligan);

        if (mulliganActions.length > 0) {
          renderer.setAffordances(null, () => undefined);
          renderer.setLocked(true);
          showMulligan(model, mulliganActions, state.seat);
          continue;
        }

        // The resolution choice panel (6.4): the pending decision's
        // candidates, exactly as enumerated. The pending view (7.1) names
        // the decision kind and chooser.
        const choiceActions = legal.filter(isChoice);
        if (choiceActions.length > 0) {
          const pending = await session.pendingView();
          renderer.setAffordances(null, () => undefined);
          renderer.setLocked(true);
          const panel = buildChoicePanel(choiceActions, view as never, catalog);
          renderer.showChoicePanel(panel, choiceActions, (action) => void submit(action));
          if (pending?.decision !== null && pending?.decision !== undefined) {
            const chooser = pending.decision.chooser ?? state.seat;
            const kind =
              typeof pending.decision.kind === 'string' ? ` (${pending.decision.kind})` : '';
            status.textContent = `Seat ${chooser} chooses${kind}`;
          }
          continue;
        }
        renderer.showChoicePanel(null, [], () => undefined);

        closeMulligan();
        renderer.setLocked(false);
        renderer.setAffordances(layer, (action) => void submit(action));
      }
    } finally {
      handling = false;
    }
  };

  host.onTransition(handle);

  // Autoplay controls (7.2): pause/resume, single-step, two speeds. The
  // AI dwell keeps the loop followable; the acting indicator is the
  // identity panel's active highlight plus the status line.
  if (Object.values(controls).some((control) => control !== 'human')) {
    host.setPacing(1200);
    const pause = document.createElement('button');
    pause.className = 'autoplay-control';
    pause.type = 'button';
    pause.textContent = 'Pause';
    pause.addEventListener('click', () => {
      host.pause();
      pause.textContent = 'Paused';
    });
    const resume = document.createElement('button');
    resume.className = 'autoplay-control';
    resume.type = 'button';
    resume.textContent = 'Resume';
    resume.addEventListener('click', () => {
      host.resume();
      pause.textContent = 'Pause';
    });
    const step = document.createElement('button');
    step.className = 'autoplay-control';
    step.type = 'button';
    step.textContent = 'Step';
    step.addEventListener('click', () => {
      host.pause();
      pause.textContent = 'Paused';
      host.stepOnce();
    });
    const slow = document.createElement('button');
    slow.className = 'autoplay-control';
    slow.type = 'button';
    slow.textContent = '1×';
    slow.addEventListener('click', () => host.setPacing(1200));
    const fast = document.createElement('button');
    fast.className = 'autoplay-control';
    fast.type = 'button';
    fast.textContent = '2×';
    fast.addEventListener('click', () => host.setPacing(500));
    autoplayBar.append(pause, resume, step, slow, fast);
  }

  // Dev-only driver for the Playwright smoke tests until every
  // interaction surface lands; tree-shaken from production builds.
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__lorcanaDev = {
      submitFirst: async (kind?: string) => {
        await host.waitForInput();
        const legal = (await session.enumerate()) as EnumeratedAction[];
        const kindOf = (action: EnumeratedAction): string => {
          const record = action as { Command?: Record<string, unknown>; Mulligan?: unknown };
          if (record.Command !== undefined) return Object.keys(record.Command)[0] ?? '';
          if (record.Mulligan !== undefined) return 'Mulligan';
          return 'Choice';
        };
        const action =
          kind === undefined ? legal[0] : legal.find((candidate) => kindOf(candidate) === kind);
        if (action === undefined) throw new Error(`no ${kind ?? 'legal'} action enumerated`);
        await host.submit(action);
        return action;
      },
      queuePending: () => host.queue.pending,
      answerChoices: async (): Promise<number> => {
        await host.waitForInput();
        let answered = 0;
        for (let guard = 0; guard < 4; guard += 1) {
          const legal = (await session.enumerate()) as EnumeratedAction[];
          const first = legal[0] as { Choice?: unknown } | undefined;
          if (first === undefined || first.Choice === undefined) break;
          await host.submit(first);
          answered += 1;
        }
        return answered;
      },
      submitPlayByDefinition: async (substr: string) => {
        await host.waitForInput();
        const legal = (await session.enumerate()) as EnumeratedAction[];
        const view = (await session.viewFor(viewer)) as {
          instances: Record<string, { definition_id: string | null }>;
        };
        const match = legal.find((action) => {
          const play = (action as { Command?: { PlayCard?: { card?: number } } }).Command?.PlayCard;
          if (play?.card === undefined) return false;
          const definition = view.instances[String(play.card)]?.definition_id ?? '';
          return definition.includes(substr);
        });
        if (match === undefined) throw new Error(`no enumerated play for ${substr}`);
        await host.submit(match);
        return match;
      },
      submitInkByDefinition: async (substr: string) => {
        await host.waitForInput();
        const legal = (await session.enumerate()) as EnumeratedAction[];
        const view = (await session.viewFor(viewer)) as {
          instances: Record<string, { definition_id: string | null }>;
        };
        const match = legal.find((action) => {
          const ink = (action as { Command?: { Ink?: { card?: number } } }).Command?.Ink;
          if (ink?.card === undefined) return false;
          const definition = view.instances[String(ink.card)]?.definition_id ?? '';
          return definition.includes(substr);
        });
        if (match === undefined) throw new Error(`no enumerated ink for ${substr}`);
        await host.submit(match);
        return match;
      },
      submitInkExcluding: async (exclusions: string[]) => {
        await host.waitForInput();
        const legal = (await session.enumerate()) as EnumeratedAction[];
        const view = (await session.viewFor(viewer)) as {
          instances: Record<string, { definition_id: string | null }>;
        };
        const match = legal.find((action) => {
          const ink = (action as { Command?: { Ink?: { card?: number } } }).Command?.Ink;
          if (ink?.card === undefined) return false;
          const definition = view.instances[String(ink.card)]?.definition_id ?? '';
          return !exclusions.some((substr) => definition.includes(substr));
        });
        if (match === undefined) throw new Error('no inkable card outside the exclusions');
        await host.submit(match);
        return match;
      },
      setAgent: (seat: number, agent: string): void => {
        void session.setAgent(seat, agent as 'heuristic' | 'random');
      },
      autoStep: async (): Promise<number> => {
        const seat = await session.engineStep();
        return seat ?? -1;
      },
      pendingView: async () => await session.pendingView(),
      eventsSince: async (cursor: number) => await session.eventsSince(cursor),
      setPacing: (ms: number): void => host.setPacing(ms),
      pause: (): void => host.pause(),
      resume: (): void => host.resume(),
      setAnimationStep: (ms: number): void => renderer.setAnimationStep(ms),
    };
  }

  host.start();
  await refresh();
}

void setup();
