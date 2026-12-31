import type { ICharacter } from '../icharacter';
import { HookTarget, HookRegistry, HookToken } from '../hooks/hook_registry';

export interface Status {
  name: string;
  duration: number;
  elapsed: number;
}

export interface StatusRemovalHelpers {
  addStatus: (statusName: string, duration: number) => void;
  hasActiveStatus?: (statusName: string) => boolean;
}

export type OnStatusRemovedCallback = (
  removedStatusName: string,
  character: Readonly<ICharacter>,
  helpers: StatusRemovalHelpers
) => void;

export interface LifecycleBookingApi {
  actNormallyWhenDying(source: string): void;
  markUnarmedCombatant(source: string): void;
  onStatusRemoved(callback: OnStatusRemovedCallback): void;
}

class LifecycleHookTarget implements HookTarget<LifecycleBookingApi> {
  public readonly id = 'lifecycle';
  private _registry: HookRegistry;
  private _bookedActNormallyWhenDying = false;
  private _bookedUnarmedCombatant = false;
  public readonly statusRemovedCallbacks: OnStatusRemovedCallback[] = [];

  public actsNormallyWhenDying = false;
  public isUnarmedCombatant = false;

  public readonly api: LifecycleBookingApi = {
    actNormallyWhenDying: () => {
      this._bookedActNormallyWhenDying = true;
    },
    markUnarmedCombatant: () => {
      this._bookedUnarmedCombatant = true;
    },
    onStatusRemoved: (cb) => {
      this.statusRemovedCallbacks.push(cb);
    }
  };

  constructor(registry: HookRegistry) {
    this._registry = registry;
  }

  public resolve(): void {
    this._registry.resolveNode('lifecycle:hooks', () => {
      this.actsNormallyWhenDying = this._bookedActNormallyWhenDying;
      this.isUnarmedCombatant = this._bookedUnarmedCombatant;
    });
  }
}

export const LIFECYCLE_HOOKS: HookToken<LifecycleBookingApi> = {
  id: 'lifecycle',
  createTarget: (registry) => new LifecycleHookTarget(registry)
};

export function doesCharacterActNormallyWhenDying(character: Readonly<ICharacter>): boolean {
  const target = character.hooks.getTarget(LIFECYCLE_HOOKS) as LifecycleHookTarget | undefined;
  if (!target) return false;
  target.resolve();
  return target.actsNormallyWhenDying;
}

export function isCharacterUnarmedCombatant(character: Readonly<ICharacter>): boolean {
  const target = character.hooks.getTarget(LIFECYCLE_HOOKS) as LifecycleHookTarget | undefined;
  if (!target) return false;
  target.resolve();
  return target.isUnarmedCombatant;
}

export function fireStatusRemovedLifecycleHooks(
  character: Readonly<ICharacter>,
  removedStatusNames: readonly string[],
  helpers: StatusRemovalHelpers
): void {
  const target = character.hooks.getTarget(LIFECYCLE_HOOKS) as LifecycleHookTarget | undefined;
  if (!target || target.statusRemovedCallbacks.length === 0) return;
  for (const statusName of removedStatusNames) {
    for (const cb of target.statusRemovedCallbacks) {
      cb(statusName, character, helpers);
    }
  }
}
