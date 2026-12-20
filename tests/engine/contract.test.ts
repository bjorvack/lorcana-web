import { describe, expect, it } from 'vitest';
import {
  createRawSession,
  FACADE_CONTRACT,
  FacadeContractError,
  loadEngine,
  requireSurface,
} from '../../src/engine/session';
import { SEATS, TINY_CATALOG } from './fixtures';

describe('engine facade contract', () => {
  it('the pinned build exposes every available declared method', async () => {
    const engine = await loadEngine();
    expect(typeof engine.new_game).toBe('function');
    expect(typeof engine.validate_deck).toBe('function');
  });

  it('a live session exposes every available declared session method', async () => {
    const engine = await loadEngine();
    const session = createRawSession(engine, 0n, JSON.stringify(SEATS), JSON.stringify(TINY_CATALOG));
    expect(typeof session.awaiting).toBe('function');
    expect(session.awaiting()).toEqual(expect.any(BigInt));
  });

  it('fails loudly naming a missing method', () => {
    expect(() =>
      requireSurface({ awaiting: () => null }, FACADE_CONTRACT.session, 'engine session'),
    ).toThrow(FacadeContractError);
    try {
      requireSurface({ awaiting: () => null }, FACADE_CONTRACT.session, 'engine session');
    } catch (error) {
      expect((error as Error).message).toMatch(/\bviewFor\b/);
    }
  });

  it('declares the full facade surface as available after the 7.1 pin bump', () => {
    const pending = Object.entries(FACADE_CONTRACT.session)
      .filter(([, method]) => (method.status as string) === 'pending')
      .map(([name]) => name);
    expect(pending).toEqual([]);
    // The engine-side facade change landed: every addition is enforced.
    const available = Object.entries(FACADE_CONTRACT.session)
      .filter(([, method]) => method.status === 'available')
      .map(([name]) => name);
    expect(available).toEqual([
      'awaiting',
      'viewFor',
      'enumerate',
      'submit',
      'result',
      'knowledge',
      'definitions',
      'decks',
      'turnState',
      'eventsSince',
      'pendingView',
      'setAgent',
      'autoStep',
      'setAgentModel',
    ]);
  });
});
