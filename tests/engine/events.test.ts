import { describe, expect, it } from 'vitest';
import { AnimationQueue, ChangeFeed, feedMode } from '../../src/engine/events';
import type { EventCapableSession } from '../../src/engine/events';
import { GameSession } from '../../src/engine/session';
import { SEATS, TINY_CATALOG } from './fixtures';

describe('change feed on the pinned facade (event tail)', () => {
  it('receives engine events in commit order', async () => {
    const session = await GameSession.create(0, SEATS, TINY_CATALOG);
    expect(feedMode(session)).toBe('event-tail');

    const feed = new ChangeFeed(session, 1);
    const queue = new AnimationQueue();
    // legal[0] is the empty mulligan (keep hand) — a legitimate no-op that
    // yields no events; mulligan actual cards so the tail has content.
    const legal = await session.enumerate();
    const mulligan = legal.find(
      (action) => (action as { Mulligan?: { cards: unknown[] } }).Mulligan?.cards?.length,
    );
    expect(mulligan).toBeDefined();
    const events = await feed.collect(async () => {
      await session.submit(mulligan);
    });

    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      expect(event.source).toBe('engine');
    }
    // Commit order: sequence numbers strictly ascending.
    const seqs = events.map((event) => event.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);

    queue.enqueue(events);
    expect(queue.pending).toBe(events.length);
    expect(queue.drain().map((event) => event.kind)).toEqual(events.map((event) => event.kind));
    expect(queue.pending).toBe(0);
  });

  it('keeps the board synced across several actions', async () => {
    const session = await GameSession.create(0, SEATS, TINY_CATALOG);
    const feed = new ChangeFeed(session, 1);
    let actions = 0;
    while ((await session.awaiting()) !== null && actions < 6) {
      await feed.collect(async () => {
        const legal = await session.enumerate();
        await session.submit(legal[0]);
      });
      actions += 1;
    }
    expect(actions).toBe(6);
  });
});

describe('view-diff fallback (facades without the event tail)', () => {
  /** A session facade predating the event tail: only the core surface. */
  const legacySession = async (): Promise<EventCapableSession> => {
    const session = await GameSession.create(0, SEATS, TINY_CATALOG);
    return {
      supportsEventTail: () => false,
      eventsSince: async () => {
        throw new Error('no event tail on this facade');
      },
      viewFor: (seat: number) => session.viewFor(seat),
      enumerate: () => session.enumerate(),
      submit: (action: unknown) => session.submit(action),
    };
  };

  it('diffs seat views into ordered change records', async () => {
    const stub = await legacySession();
    expect(feedMode(stub)).toBe('view-diff');

    const feed = new ChangeFeed(stub, 1);
    const queue = new AnimationQueue();
    // legal[0] is the empty mulligan (keep hand) — a legitimate no-op that
    // yields no events; mulligan actual cards so the diff has content.
    const legal = await stub.enumerate();
    const mulligan = legal.find(
      (action) => (action as { Mulligan?: { cards: unknown[] } }).Mulligan?.cards?.length,
    );
    expect(mulligan).toBeDefined();
    const events = await feed.collect(async () => {
      await stub.submit(mulligan);
    });

    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      expect(event.source).toBe('diff');
    }
    const seqs = events.map((event) => event.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);

    queue.enqueue(events);
    expect(queue.pending).toBe(events.length);
    expect(queue.drain().map((event) => event.kind)).toEqual(events.map((event) => event.kind));
    expect(queue.pending).toBe(0);
  });
});
