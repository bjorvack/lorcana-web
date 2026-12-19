import type { GameSession } from './session';
import type { EngineEvent, EventTail } from './session';

/**
 * The change feed between the engine and the renderer (design D2): after
 * every applied action it yields what the action committed, in commit
 * order, for the animation queue.
 *
 * Two sources, selected by capability:
 * - `event-tail` — the facade's `eventsSince` addition once the pin lands;
 *   carries cause, zones, and payment provenance (engine-session spec).
 * - `view-diff` — the fallback until then: consecutive seat views diffed
 *   into coarse change records. Coarser than real events (no cause), but
 *   commit-ordered and sufficient to keep the board in sync.
 */

/** One change committed by the engine, ready for animation. */
export interface StreamEvent {
  readonly seq: number;
  readonly source: 'engine' | 'diff';
  readonly kind: string;
  readonly payload: unknown;
}

/** Buffered board changes waiting to be played as animations. */
export class AnimationQueue {
  private events: StreamEvent[] = [];

  enqueue(events: readonly StreamEvent[]): void {
    this.events.push(...events);
  }

  /** Takes everything buffered, oldest first. */
  drain(): StreamEvent[] {
    return this.events.splice(0);
  }

  get pending(): number {
    return this.events.length;
  }
}

export type FeedMode = 'event-tail' | 'view-diff';

/** The subset of `GameSession` the feed consumes. */
export interface EventCapableSession {
  supportsEventTail(): boolean;
  eventsSince(cursor: number): Promise<EventTail>;
  viewFor(seat: number): Promise<unknown>;
  enumerate(): Promise<unknown[]>;
  submit(action: unknown): Promise<void>;
}

export function feedMode(session: EventCapableSession): FeedMode {
  return session.supportsEventTail() ? 'event-tail' : 'view-diff';
}

/** Minimal projection of the engine `GameView` JSON used for diffing. */
export interface ViewSnapshot {
  instances: Record<
    string,
    {
      location?: { zone?: string; owner?: number };
      [field: string]: unknown;
    }
  >;
  lore: Record<string, number>;
  turn: unknown;
}

function projectView(view: unknown): ViewSnapshot {
  const record = (view ?? {}) as Record<string, unknown>;
  return {
    instances: (record.instances ?? {}) as ViewSnapshot['instances'],
    lore: (record.lore ?? {}) as Record<string, number>,
    turn: record.turn,
  };
}

function zoneOf(instance: ViewSnapshot['instances'][string]): string {
  const zone = instance.location?.zone;
  return typeof zone === 'string' ? zone : '';
}

export class ChangeFeed {
  private cursor = 0;

  constructor(
    private readonly session: EventCapableSession,
    private readonly viewer: number,
  ) {}

  /**
   * Runs one action and returns the changes it committed, in order.
   * Errors thrown by `action` propagate unchanged (a rejected action
   * commits nothing).
   */
  async collect(action: () => Promise<void>): Promise<readonly StreamEvent[]> {
    const mark = await this.mark();
    await action();
    return this.since(mark);
  }

  /** Snapshots the point a change interval starts from. */
  async mark(): Promise<ChangeMark> {
    if (feedMode(this.session) === 'event-tail') {
      return { mode: 'event-tail', cursor: this.cursor };
    }
    return {
      mode: 'view-diff',
      view: projectView(await this.session.viewFor(this.viewer)),
    };
  }

  /** The changes committed since `mark`, in commit order. */
  async since(mark: ChangeMark): Promise<readonly StreamEvent[]> {
    if (mark.mode === 'event-tail') {
      const tail = await this.session.eventsSince(mark.cursor);
      this.cursor = tail.cursor;
      return tail.events.map((event: EngineEvent, index) => ({
        seq: typeof event.id === 'number' ? event.id : mark.cursor + index,
        source: 'engine' as const,
        kind: typeof event.kind === 'string' ? event.kind : 'event',
        payload: event,
      }));
    }
    const after = projectView(await this.session.viewFor(this.viewer));
    return diffViews(mark.view, after);
  }
}

/** Opaque starting point for a change interval. */
export type ChangeMark =
  | { readonly mode: 'event-tail'; readonly cursor: number }
  | { readonly mode: 'view-diff'; readonly view: ViewSnapshot };

/** Diffs two seat views into ordered change records (fallback source). */
export function diffViews(
  before: ViewSnapshot,
  after: ViewSnapshot,
): readonly StreamEvent[] {
  const events: StreamEvent[] = [];
  let seq = 0;

  const ids = [...new Set([...Object.keys(before.instances), ...Object.keys(after.instances)])];
  ids.sort((a, b) => Number(a) - Number(b));
  for (const id of ids) {
    const was = before.instances[id];
    const now = after.instances[id];
    if (was !== undefined && now === undefined) {
      events.push({ seq: seq++, source: 'diff', kind: 'instance-removed', payload: { id } });
    } else if (was === undefined && now !== undefined) {
      events.push({ seq: seq++, source: 'diff', kind: 'instance-added', payload: { id, instance: now } });
    } else if (was !== undefined && now !== undefined && JSON.stringify(was) !== JSON.stringify(now)) {
      const moved = zoneOf(was) !== zoneOf(now) || was.location?.owner !== now.location?.owner;
      events.push({
        seq: seq++,
        source: 'diff',
        kind: moved ? 'instance-moved' : 'instance-updated',
        payload: { id, before: was, after: now },
      });
    }
  }

  const players = [...new Set([...Object.keys(before.lore), ...Object.keys(after.lore)])];
  players.sort((a, b) => Number(a) - Number(b));
  for (const player of players) {
    if (before.lore[player] !== after.lore[player]) {
      events.push({
        seq: seq++,
        source: 'diff',
        kind: 'lore-changed',
        payload: { player: Number(player), from: before.lore[player], to: after.lore[player] },
      });
    }
  }

  if (JSON.stringify(before.turn) !== JSON.stringify(after.turn)) {
    events.push({ seq: seq++, source: 'diff', kind: 'turn-changed', payload: { before: before.turn, after: after.turn } });
  }

  return events;
}
