/**
 * Declared contract with the engine's wasm facade (`lorcana-wasm`), pinned
 * by `engine-pin.json` (design D1).
 *
 * The surface lives in `contract.json` — one source of truth shared with
 * the build-time contract gate (8.2) — and every entry is enforced at load
 * time: a pinned build missing any of them fails loudly, naming the gap.
 * Entries may be marked `pending` while an engine-side change is in
 * flight; pending names are provisional and adapt at the pin bump.
 */

import init, * as glue from '../engine/pkg/lorcana_wasm.js';
import contractJson from './contract.json';

export interface FacadeMethod {
  /** Export name on the wasm module (module) or session object (session). */
  readonly export: string;
  readonly status: 'available' | 'pending';
}

export interface FacadeMethod {
  /** Export name on the wasm module (module) or session object (session). */
  readonly export: string;
  readonly status: 'available' | 'pending';
}

export interface FacadeContract {
  readonly module: Readonly<Record<string, FacadeMethod>>;
  readonly session: Readonly<Record<string, FacadeMethod>>;
}

export const FACADE_CONTRACT = contractJson as unknown as FacadeContract;

/** Raw facade for one live game, as exposed by wasm-bindgen. */
export interface EngineSession {
  /** Seat the machine waits on, or undefined when the game ended. */
  awaiting(): bigint | undefined;
  /** Redacted per-seat view as JSON. */
  viewFor(player: bigint): string;
  /** Legal actions for the awaiting seat as JSON. */
  enumerate(): string;
  /** Applies one enumerated action; throws on rejection (CR 1.7.6). */
  submit(actionJson: string): void;
  /** Game result as JSON, or undefined while the game runs. */
  result(): string | undefined;
  /** Public card knowledge as JSON. */
  knowledge(): string;
  /** Loaded card definitions as JSON. */
  definitions(): string;
  /** Seat decklists as JSON. */
  decks(): string;
  /** Turn number and active player as JSON. */
  turn_state(): string;
  /** Events committed after the cursor, as JSON. */
  eventsSince(cursor: bigint): string;
  /** The ordered public bag and the pending decision, as JSON. */
  pendingView(): string;
  /** Attaches a registered arena agent to a seat. */
  set_agent(player: bigint, agent: string): void;
  /** Applies one agent decision for the awaiting seat; returns the seat. */
  auto_step(): bigint;
  /** Delivers trained-model weights and attaches the trained agent. */
  set_agent_model(player: bigint, weights: Uint8Array): void;
}

/** Raw module-level facade. */
export interface EngineModule {
  new_game(seed: bigint, seatsJson: string, definitionsJson: string): EngineSession;
  validate_deck(seatsJson: string, definitionsJson: string, snapshotRon: string): void;
}

export class FacadeContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FacadeContractError';
  }
}

type MethodMap = Readonly<Record<string, FacadeMethod>>;

/**
 * Enforces the `available` half of a declared surface, naming every gap.
 * `pending` methods are deliberately not required.
 */
export function requireSurface(
  candidate: object,
  methods: MethodMap,
  what: string,
): void {
  const record = candidate as Record<string, unknown>;
  const missing = Object.values(methods)
    .filter((m) => m.status === 'available' && typeof record[m.export] !== 'function')
    .map((m) => m.export);
  if (missing.length > 0) {
    throw new FacadeContractError(
      `${what} is missing declared method(s): ${missing.join(', ')}` +
        ' — the pinned engine build predates the declared facade surface' +
        ' (engine-pin.json); bump the pin or fix the contract.',
    );
  }
}

let cached: EngineModule | undefined;

/**
 * Initialises the wasm engine and enforces the module contract. In the
 * browser the glue fetches the wasm asset itself; under node (vitest) the
 * bytes are passed in explicitly because node's fetch cannot read file
 * URLs.
 */
export async function loadEngine(): Promise<EngineModule> {
  if (cached) return cached;
  const isNode = typeof process !== 'undefined' && process.versions?.node !== undefined;
  if (isNode) {
    const specifier = 'node:fs/promises';
    const { readFile } = await import(/* @vite-ignore */ specifier);
    const bytes = await readFile(
      new URL('../engine/pkg/lorcana_wasm_bg.wasm', import.meta.url),
    );
    await init({ module_or_path: bytes });
  } else {
    await init();
  }
  const module = glue as unknown as EngineModule;
  requireSurface(module, FACADE_CONTRACT.module, 'engine module');
  cached = module;
  return module;
}

/** Creates a raw session and enforces the session-instance contract. */
export function createRawSession(
  engine: EngineModule,
  seed: bigint,
  seatsJson: string,
  definitionsJson: string,
): EngineSession {
  const session = engine.new_game(seed, seatsJson, definitionsJson);
  requireSurface(session, FACADE_CONTRACT.session, 'engine session');
  return session;
}

/** One seat specification: player id + decklist in definition ids. */
export interface SeatSpec {
  readonly player: number;
  readonly deck: readonly string[];
  /**
   * The deck's declared inks, honored by deck validation (the engine
   * derives inks from the definitions at setup; the declaration only
   * feeds the legality check).
   */
  readonly inks?: readonly string[];
}

/** Recorded game result (engine `GameResult`). */
export interface GameResult {
  readonly winner: number;
  readonly reason: string;
}

/** One event with its full provenance, as carried by the tail. */
export interface EngineEvent {
  readonly id: number;
  readonly kind: string;
  readonly [field: string]: unknown;
}

/** The event tail: events after a cursor plus the resume cursor. */
export interface EventTail {
  readonly cursor: number;
  readonly events: readonly EngineEvent[];
}

/** One queued bag entry (public, CR 7.1.2.1). */
export interface PendingBagEntry {
  readonly effect_id: number;
  readonly controller: number;
  readonly source: number | null;
  readonly trigger_card: number | null;
  readonly name: string | null;
  readonly kind: 'ability' | 'effect';
}

/** The pending decision context for the choice panel. */
export interface PendingDecision {
  readonly kind?: string;
  readonly chooser?: number;
  readonly [field: string]: unknown;
}

/** The pending view: the ordered bag plus the current decision. */
export interface PendingView {
  readonly bag: readonly PendingBagEntry[];
  readonly decision: PendingDecision | null;
}

/** A failure surfaced by the engine while driving a session. */
export class EngineError extends Error {
  constructor(
    /** The facade operation that rejected. */
    readonly operation: string,
    cause: unknown,
  ) {
    super(`${operation}: ${messageOf(cause)}`);
    this.name = 'EngineError';
    this.cause = cause;
  }
}

function messageOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause;
  return String(cause);
}

/**
 * Typed lifecycle over one raw engine session: decision polling, the
 * legal-action surface, and the game result. Every engine rejection is
 * surfaced as an `EngineError` (CR 1.7.6: a rejected submit leaves the
 * state untouched).
 */
export class GameSession {
  private constructor(private readonly raw: EngineSession) {}

  /** Sets a game up from a seed, two seat specs, and the card catalog. */
  static async create(
    seed: number,
    seats: readonly SeatSpec[],
    catalog: readonly unknown[],
  ): Promise<GameSession> {
    const engine = await loadEngine();
    try {
      return new GameSession(
        createRawSession(
          engine,
          BigInt(seed),
          JSON.stringify(seats),
          JSON.stringify(catalog),
        ),
      );
    } catch (error) {
      throw new EngineError('new_game', error);
    }
  }

  /**
   * Validates decklists against a committed format snapshot, entirely
   * client-side. Rejects with an `EngineError` carrying the engine's
   * legality diagnostics, one per line.
   */
  static async validateDecks(
    seats: readonly SeatSpec[],
    catalog: readonly unknown[],
    snapshotRon: string,
  ): Promise<void> {
    const engine = await loadEngine();
    try {
      engine.validate_deck(JSON.stringify(seats), JSON.stringify(catalog), snapshotRon);
    } catch (error) {
      throw new EngineError('validate_deck', error);
    }
  }

  /** The seat that must act next, or null once the game has ended. */
  async awaiting(): Promise<number | null> {
    const seat = this.raw.awaiting();
    return seat === undefined ? null : Number(seat);
  }

  /** The redacted view for one seat (engine `GameView` JSON). */
  async viewFor(seat: number): Promise<unknown> {
    return this.parse('viewFor', () => this.raw.viewFor(BigInt(seat)));
  }

  /** The complete legal-action set for the awaiting seat. */
  async enumerate(): Promise<unknown[]> {
    const parsed = await this.parse('enumerate', () => this.raw.enumerate());
    if (!Array.isArray(parsed)) {
      throw new EngineError('enumerate', 'expected an array of legal actions');
    }
    return parsed;
  }

  /** Submits one enumerated action; rejects without state change if illegal. */
  async submit(action: unknown): Promise<void> {
    try {
      this.raw.submit(JSON.stringify(action));
    } catch (error) {
      throw new EngineError('submit', error);
    }
  }

  /** The game result, or null while the game runs. */
  async result(): Promise<GameResult | null> {
    const json = await this.call('result', () => this.raw.result());
    if (json === undefined) return null;
    const parsed = this.decode('result', json);
    const { winner, reason } = parsed as { winner?: unknown; reason?: unknown };
    if (typeof winner !== 'number' || typeof reason !== 'string') {
      throw new EngineError('result', `unexpected result shape: ${JSON.stringify(parsed)}`);
    }
    return { winner, reason };
  }

  /** Public card knowledge (engine `Knowledge` JSON). */
  async knowledge(): Promise<unknown> {
    return this.parse('knowledge', () => this.raw.knowledge());
  }

  /** The definitions the session was set up with. */
  async definitions(): Promise<unknown[]> {
    const parsed = await this.parse('definitions', () => this.raw.definitions());
    if (!Array.isArray(parsed)) {
      throw new EngineError('definitions', 'expected an array of definitions');
    }
    return parsed;
  }

  /** The seat decklists, keyed by player id. */
  async decks(): Promise<Record<string, string[]>> {
    return (await this.parse('decks', () => this.raw.decks())) as Record<string, string[]>;
  }

  /** Turn number and active player (engine turn state JSON). */
  async turnState(): Promise<unknown> {
    return this.parse('turn_state', () => this.raw.turn_state());
  }

  /** Whether the pinned facade exposes the event-tail addition. */
  supportsEventTail(): boolean {
    return typeof (this.raw as { eventsSince?: unknown }).eventsSince === 'function';
  }

  /**
   * Events committed after `cursor`, in order, with full provenance.
   * The returned cursor is the log's last delivered sequence; the next
   * call resumes from it.
   */
  async eventsSince(cursor: number): Promise<EventTail> {
    const raw = this.raw as EngineSession;
    if (typeof raw.eventsSince !== 'function') return { cursor, events: [] };
    const parsed = (await this.parse('eventsSince', () => raw.eventsSince(BigInt(cursor)))) as {
      cursor?: number;
      events?: unknown[];
    };
    return {
      cursor: parsed.cursor ?? cursor,
      events: Array.isArray(parsed.events) ? (parsed.events as EngineEvent[]) : [],
    };
  }

  /** Whether the pinned facade exposes agent stepping. */
  supportsAgentStepping(): boolean {
    return typeof (this.raw as { auto_step?: unknown }).auto_step === 'function';
  }

  /**
   * Delivers trained-model weights (the engine's committed burnpack
   * artifact, exported to `public/models/trained.bpk`) and attaches the
   * trained agent to the seat. The artifact's vocabulary and feature
   * schema are verified against the game before any decision.
   */
  async setAgentModel(seat: number, weights: Uint8Array): Promise<void> {
    const raw = this.raw as EngineSession;
    if (typeof raw.set_agent_model !== 'function') {
      throw new EngineError(
        'setAgentModel',
        'the pinned facade predates the trained model; bump the engine pin',
      );
    }
    try {
      raw.set_agent_model(BigInt(seat), weights);
    } catch (error) {
      throw new EngineError('setAgentModel', error);
    }
  }

  /**
   * Attaches a registered arena agent (e.g. `heuristic`) to a seat so the
   * engine decides that seat's actions (design D8).
   */
  async setAgent(seat: number, agent: 'heuristic' | 'random'): Promise<void> {
    const raw = this.raw as EngineSession;
    if (typeof raw.set_agent !== 'function') {
      throw new EngineError(
        'setAgent',
        'the pinned facade predates agent stepping; bump the engine pin (task 7.1)',
      );
    }
    try {
      raw.set_agent(BigInt(seat), agent);
    } catch (error) {
      throw new EngineError('setAgent', error);
    }
  }

  /**
   * Applies exactly one engine-side agent decision for the awaiting seat.
   * Returns the seat that acted, or null when the game has ended.
   */
  async engineStep(): Promise<number | null> {
    const raw = this.raw as EngineSession;
    if (typeof raw.auto_step !== 'function') {
      throw new EngineError(
        'engineStep',
        'the pinned facade predates agent stepping; bump the engine pin (task 7.1)',
      );
    }
    try {
      return Number(raw.auto_step());
    } catch (error) {
      throw new EngineError('engineStep', error);
    }
  }

  /**
   * The ordered public bag and the pending decision (engine `pendingView`).
   * Null when the pinned facade predates the addition.
   */
  async pendingView(): Promise<PendingView | null> {
    const raw = this.raw as EngineSession;
    if (typeof raw.pendingView !== 'function') return null;
    return (await this.parse('pendingView', () => raw.pendingView())) as PendingView;
  }

  private async call(
    operation: string,
    invoke: () => string | undefined,
  ): Promise<string | undefined> {
    try {
      return invoke();
    } catch (error) {
      throw new EngineError(operation, error);
    }
  }

  private decode(operation: string, json: string): unknown {
    try {
      return JSON.parse(json) as unknown;
    } catch (error) {
      throw new EngineError(operation, error);
    }
  }

  private async parse(operation: string, invoke: () => string): Promise<unknown> {
    const json = await this.call(operation, invoke);
    return json === undefined ? null : this.decode(operation, json);
  }
}
