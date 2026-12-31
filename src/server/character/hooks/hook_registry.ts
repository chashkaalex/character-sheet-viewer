/**
 * Encapsulated HookRegistry & Leaves-to-Root DAG Resolution Engine.
 *
 * - Mutable domains (Weapons, Unarmed, TWF, FullAttack, ArmorClass, Movement, Lifecycle,
 *   SpellCasting, Properties) export typed `HookToken<TApi>` descriptors.
 * - Mutating entities (Classes, Races, Feats, Flaws, Items, Spells, Statuses) acquire
 *   a domain's `TApi` via `character.hooks.acquire(TOKEN)` during the `BOOKING` phase.
 * - During `RESOLVING`, `resolveNode(nodeId, computeFn)` resolves every node lazily
 *   from leaves to root, forbidding premature reads during `BOOKING` and catching
 *   any genuine dependency cycles (`A -> B -> A`).
 */

export type ResolutionPhase = 'BOOKING' | 'RESOLVING' | 'RESOLVED';
export type NodeResolutionState = 'UNRESOLVED' | 'RESOLVING' | 'RESOLVED';

export class PrematureResolutionReadError extends Error {
  public readonly nodeId: string;
  constructor(nodeId: string) {
    super(
      `PrematureResolutionReadError: Cannot read computed state of '${nodeId}' during BOOKING phase. Book a lazy hook or valueResolver instead.`
    );
    this.name = 'PrematureResolutionReadError';
    this.nodeId = nodeId;
  }
}

export class DependencyCycleError extends Error {
  public readonly cyclePath: string[];
  constructor(cyclePath: string[]) {
    super(`DependencyCycleError: Circular dependency detected during DAG resolution: ${cyclePath.join(' -> ')}`);
    this.name = 'DependencyCycleError';
    this.cyclePath = cyclePath;
  }
}

export interface HookTarget<TApi> {
  readonly id: string;
  /** Encapsulated booking API exposed to mutating entities during BOOKING. */
  readonly api: TApi;
  /** Resolves booked mutations during RESOLVING (leaves-to-root). */
  resolve(): void;
}

export interface HookToken<TApi> {
  readonly id: string;
  createTarget(registry: HookRegistry): HookTarget<TApi>;
}

export class HookRegistry {
  private _phase: ResolutionPhase;
  private _targets = new Map<string, HookTarget<unknown>>();
  private _nodeStates = new Map<string, NodeResolutionState>();
  private _resolutionStack: string[] = [];
  private _invalidationListeners: Array<() => void> = [];

  constructor(initialPhase: ResolutionPhase = 'RESOLVED') {
    this._phase = initialPhase;
  }

  public get phase(): ResolutionPhase {
    return this._phase;
  }

  /** Transitions the registry into strict BOOKING mode (forbidding computed reads). */
  public beginBooking(): void {
    this._phase = 'BOOKING';
    this._nodeStates.clear();
    this._resolutionStack = [];
  }

  /** Registers an invalidation callback invoked if post-resolution mutations occur (e.g. in standalone unit tests). */
  public onInvalidate(listener: () => void): void {
    this._invalidationListeners.push(listener);
  }

  /** Clears memoized node resolution states so post-parse test mutations recompute cleanly. */
  public invalidateComputedState(): void {
    if (this._phase === 'RESOLVING') {
      return;
    }
    this._nodeStates.clear();
    for (const listener of this._invalidationListeners) {
      listener();
    }
  }

  /**
   * Used by a Mutable Domain Owner (e.g. Weapon, Twf, SpellCasting) to obtain or register
   * its private `HookTarget<TApi>` instance.
   */
  public ensureTarget<TApi>(
    token: HookToken<TApi>,
    explicitTarget?: HookTarget<TApi>
  ): HookTarget<TApi> {
    let existing = this._targets.get(token.id) as HookTarget<TApi> | undefined;
    if (!existing) {
      existing = explicitTarget ?? token.createTarget(this);
      this._targets.set(token.id, existing as HookTarget<unknown>);
    }
    return existing;
  }

  /**
   * Used by a Mutable Domain Owner during RESOLVING/RESOLVED to inspect its target
   * without instantiating one if nothing was booked.
   */
  public getTarget<TApi>(token: HookToken<TApi>): HookTarget<TApi> | undefined {
    return this._targets.get(token.id) as HookTarget<TApi> | undefined;
  }

  /**
   * Used by Mutating Entities (Classes, Races, Feats, Flaws, Items, Spells, Statuses)
   * to acquire a domain's encapsulated booking API.
   * Forbids new bookings while mid-resolution (`phase === 'RESOLVING'`).
   */
  public acquire<TApi>(token: HookToken<TApi>): TApi {
    if (this._phase === 'RESOLVING') {
      throw new Error(
        `HookRegistry: Cannot acquire booking API '${token.id}' while phase is RESOLVING (active stack: ${this._resolutionStack.join(' -> ')}).`
      );
    }
    const target = this.ensureTarget(token);
    if (this._phase === 'RESOLVED') {
      this.invalidateComputedState();
    }
    return target.api;
  }

  /**
   * Resolves a single DAG node/facet leaves-to-root:
   * - Throws `PrematureResolutionReadError` if called while `phase === 'BOOKING'`.
   * - Throws `DependencyCycleError` if `nodeId` is already `'RESOLVING'` on the stack.
   * - Memoizes `computeFn` so each node computes at most once per resolution pass.
   */
  public resolveNode(nodeId: string, computeFn: () => void): void {
    if (this._phase === 'BOOKING') {
      throw new PrematureResolutionReadError(nodeId);
    }

    const state = this._nodeStates.get(nodeId) ?? 'UNRESOLVED';
    if (state === 'RESOLVED') {
      return;
    }
    if (state === 'RESOLVING') {
      throw new DependencyCycleError([...this._resolutionStack, nodeId]);
    }

    this._nodeStates.set(nodeId, 'RESOLVING');
    this._resolutionStack.push(nodeId);
    try {
      computeFn();
      this._nodeStates.set(nodeId, 'RESOLVED');
    } catch (err) {
      this._nodeStates.set(nodeId, 'UNRESOLVED');
      throw err;
    } finally {
      this._resolutionStack.pop();
    }
  }

  /**
   * Transitions from `BOOKING` -> `RESOLVING`, resolves all registered targets
   * and any root finalizer callback (leaves-to-root), then marks `RESOLVED`.
   */
  public resolveAll(finalizer?: () => void): void {
    this._phase = 'RESOLVING';
    this._nodeStates.clear();
    this._resolutionStack = [];
    try {
      for (const target of this._targets.values()) {
        target.resolve();
      }
      if (finalizer) {
        finalizer();
      }
      this._phase = 'RESOLVED';
    } catch (err) {
      this._phase = 'RESOLVED';
      throw err;
    }
  }
}
