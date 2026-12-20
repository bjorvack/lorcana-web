import { AnimationQueue, ChangeFeed, type ChangeMark, type StreamEvent } from './events';
import { EngineError, GameSession, type GameResult } from './session';

/**
 * The game loop owner (design D2): polls the awaiting seat, branches on
 * seat control — engine agent step for AI seats, a gate for human seats —
 * applies actions through the change feed, enqueues animations, and only
 * then unlocks input.
 *
 * The client never decides actions: AI seats step inside the engine (the
 * facade addition landing with the 7.1 pin bump), human seats submit what
 * the UI collected from the enumeration.
 */

/** Who drives a seat. */
export type SeatControl = 'human' | 'ai' | 'ai-trained';

/** The engine agents a seat can be driven by (design D8). */
export type SeatAgent = 'heuristic' | 'random' | 'trained';

/** Observable host phase — the input-lock state machine. */
export type HostState =
  | { readonly phase: 'idle' }
  /** A human seat may act: input unlocked for that seat only. */
  | { readonly phase: 'awaiting-input'; readonly seat: number }
  /** An AI seat is acting: input locked. */
  | { readonly phase: 'acting'; readonly seat: number }
  /** An action is being applied and its animations queued: input locked. */
  | { readonly phase: 'animating' }
  /** The engine recorded a result. */
  | { readonly phase: 'ended'; readonly result: GameResult }
  /** The loop failed (setup or engine rejection): input locked. */
  | { readonly phase: 'failed'; readonly error: Error };

/** Raised when input arrives while the host has input locked. */
export class InputLockedError extends Error {
  constructor(state: HostState) {
    super(`input rejected while host is ${state.phase}`);
    this.name = 'InputLockedError';
  }
}

/** Raised by `waitForInput` when the game ends before input unlocks. */
export class GameEndedError extends Error {
  constructor() {
    super('the game ended before input unlocked');
    this.name = 'GameEndedError';
  }
}

export class GameHost {
  readonly queue: AnimationQueue;

  private state: HostState = { phase: 'idle' };
  private feed: ChangeFeed;
  private gate: Deferred<void> | undefined;
  private stableWaiters: Array<() => void> = [];
  private inputWaiters: Array<{
    seat: number | undefined;
    resolve: (seat: number) => void;
    reject: (error: Error) => void;
  }> = [];
  private transitions: Array<(state: HostState) => void> = [];
  private finished = deferred<GameResult>();
  private pacingMs = 0;
  private paused = false;
  private stepRequests = 0;
  private resumeWaiters: Array<() => void> = [];
  private trainedWeights: Uint8Array | undefined;

  constructor(
    private readonly session: GameSession,
    private readonly controls: Readonly<Record<number, SeatControl>>,
    viewer: number,
    queue: AnimationQueue = new AnimationQueue(),
    trainedWeights?: Uint8Array,
  ) {
    this.queue = queue;
    this.feed = new ChangeFeed(session, viewer);
    this.trainedWeights = trainedWeights;
    // `ended()` may never be observed (fire-and-forget hosts); silence the
    // otherwise-unhandled rejection.
    this.finished.promise.catch(() => {});
  }

  /** Minimum dwell time between AI actions (autoplay pacing, 7.2). */
  setPacing(ms: number): void {
    this.pacingMs = Math.max(0, ms);
  }

  /** Pauses the AI loop at the next decision boundary. */
  pause(): void {
    this.paused = true;
  }

  /** Resumes the AI loop. */
  resume(): void {
    this.paused = false;
    this.releaseWaiters();
  }

  /** Applies exactly one AI decision while paused, then blocks again. */
  stepOnce(): void {
    this.stepRequests += 1;
    this.releaseWaiters();
  }

  private releaseWaiters(): void {
    for (const resolve of this.resumeWaiters.splice(0)) {
      resolve();
    }
  }

  /** The pacing gate: dwell time per AI action, pausing, and stepping. */
  private async pace(): Promise<void> {
    while (this.paused && this.stepRequests === 0) {
      await new Promise<void>((resolve) => {
        this.resumeWaiters.push(resolve);
      });
    }
    if (this.stepRequests > 0) {
      // One stepped decision, then block again until resumed.
      this.stepRequests -= 1;
      if (this.pacingMs > 0) await sleep(this.pacingMs);
      if (this.paused) {
        await new Promise<void>((resolve) => {
          this.resumeWaiters.push(resolve);
        });
      }
      return;
    }
    if (this.pacingMs > 0) await sleep(this.pacingMs);
  }

  /** Observes every phase transition from now on. */
  onTransition(listener: (state: HostState) => void): void {
    this.transitions.push(listener);
  }

  getState(): HostState {
    return this.state;
  }

  /** Input for `seat` is accepted exactly while the host awaits that seat. */
  isInputUnlocked(seat: number): boolean {
    return this.state.phase === 'awaiting-input' && this.state.seat === seat;
  }

  /**
   * Resolves with the unlocked seat once input unlocks (immediately if it
   * already has). Rejects if the loop fails or the game ends first.
   */
  waitForInput(seat?: number): Promise<number> {
    const current = this.state;
    if (current.phase === 'awaiting-input' && (seat === undefined || current.seat === seat)) {
      return Promise.resolve(current.seat);
    }
    return new Promise((resolve, reject) => {
      this.inputWaiters.push({ seat, resolve, reject });
    });
  }

  /** Resolves when the game ends; rejects if the loop failed. */
  ended(): Promise<GameResult> {
    return this.finished.promise;
  }

  /** Starts the loop, attaching agents to every AI seat. Failures surface
   * through `ended()` and the state. */
  start(): void {
    void (async () => {
      try {
        for (const [seat, control] of Object.entries(this.controls)) {
          if (control === 'ai') {
            await this.session.setAgent(Number(seat), 'heuristic');
          } else if (control === 'ai-trained') {
            if (this.trainedWeights === undefined) {
              throw new Error(
                `seat ${seat} is configured for the trained model but no weights were loaded`,
              );
            }
            await this.session.setAgentModel(Number(seat), this.trainedWeights);
          }
        }
      } catch (error) {
        this.fail(asError(error));
        return;
      }
      void this.run();
    })();
  }

  /**
   * Human input for the awaiting seat. Applies the action, enqueues its
   * animations, and resolves once the loop has settled at the next
   * decision point (or the end). A rejected action (CR 1.7.6) changes
   * nothing: the same decision stays open and the rejection surfaces to
   * the caller.
   */
  async submit(action: unknown): Promise<void> {
    const state = this.state;
    if (state.phase !== 'awaiting-input') {
      throw new InputLockedError(state);
    }
    const seat = state.seat;
    this.setState({ phase: 'animating' });

    let mark: ChangeMark;
    try {
      mark = await this.feed.mark();
    } catch (error) {
      this.fail(asError(error));
      throw error;
    }

    try {
      await this.session.submit(action);
    } catch (error) {
      this.setState({ phase: 'awaiting-input', seat });
      throw error;
    }

    let events: readonly StreamEvent[];
    try {
      events = await this.feed.since(mark);
    } catch (error) {
      this.fail(asError(error));
      throw error;
    }

    this.queue.enqueue(events);
    this.gate?.resolve();
    await this.waitStable();
  }

  private async run(): Promise<void> {
    try {
      for (;;) {
        const seat = await this.session.awaiting();
        if (seat === null) {
          const result = await this.session.result();
          if (result === null) {
            throw new Error('the engine ended the game without recording a result');
          }
          this.setState({ phase: 'ended', result });
          this.finished.resolve(result);
          this.notifyStable();
          return;
        }
        if ((this.controls[seat] ?? 'human') !== 'human') {
          this.setState({ phase: 'acting', seat });
          await this.pace();
          const mark = await this.feed.mark();
          await this.session.engineStep();
          this.queue.enqueue(await this.feed.since(mark));
          this.notifyStable();
          continue;
        }
        this.gate = deferred<void>();
        this.setState({ phase: 'awaiting-input', seat });
        this.notifyStable();
        await this.gate.promise;
        this.gate = undefined;
      }
    } catch (error) {
      this.fail(asError(error));
    }
  }

  /** Resolves once the loop reaches its next stable point. */
  private waitStable(): Promise<void> {
    return new Promise((resolve) => {
      this.stableWaiters.push(resolve);
    });
  }

  private notifyStable(): void {
    for (const resolve of this.stableWaiters.splice(0)) {
      resolve();
    }
  }

  private setState(state: HostState): void {
    this.state = state;
    if (state.phase === 'awaiting-input') {
      for (const waiter of this.inputWaiters.splice(0)) {
        if (waiter.seat === undefined || waiter.seat === state.seat) {
          waiter.resolve(state.seat);
        } else {
          this.inputWaiters.push(waiter);
        }
      }
    } else if (state.phase === 'failed') {
      for (const waiter of this.inputWaiters.splice(0)) {
        waiter.reject(state.error);
      }
    } else if (state.phase === 'ended') {
      for (const waiter of this.inputWaiters.splice(0)) {
        waiter.reject(new GameEndedError());
      }
    }
    for (const listener of this.transitions) {
      listener(state);
    }
  }

  private fail(error: Error): void {
    this.setState({ phase: 'failed', error });
    this.finished.reject(error);
    this.notifyStable();
  }  /** The loop failure, if any (for diagnostics after a rejection). */
  get error(): Error | undefined {
    return this.state.phase === 'failed' ? this.state.error : undefined;
  }
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
