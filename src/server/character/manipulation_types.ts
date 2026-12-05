import type { ICharacter } from './icharacter';
import type { SpellSlotData } from './common_types';
import type { ManeuverStateUpdate } from './maneuvers';

export type UpdateHpCallback = (
  character: ICharacter,
  amount: number,
  actionType: 'inflict' | 'cure',
  helpers: {
    addStatus: (statusName: string, duration: number) => void;
    removeStatus: (statusName: string) => void;
  }
) => void;

export type OnCastSpellCallback = (
  character: ICharacter,
  slotData: SpellSlotData,
  context: { statusName: string; duration: number },
  helpers: {
    addStatus: (statusName: string, duration: number) => void;
    removeStatus: (statusName: string) => void;
  }
) => void;

export interface CombatLifecycleHelpers {
  addStatus: (statusName: string, duration: number) => void;
  removeStatus: (statusName: string) => void;
  updateManeuverStates: (updates: Record<string, ManeuverStateUpdate>) => void;
  rollDie: (sides: number, label: string) => { result: number; detail: string };
  appendMessage: (message: string) => void;
}

export type OnStartCombatCallback = (
  character: ICharacter,
  helpers: CombatLifecycleHelpers
) => void;

export type OnRoundElapsedCallback = (
  character: ICharacter,
  roundsElapsed: number,
  helpers: CombatLifecycleHelpers
) => void;

export type OnEndCombatCallback = (
  character: ICharacter,
  helpers: CombatLifecycleHelpers
) => void;

export type OnRecoverManeuversCallback = (
  character: ICharacter,
  helpers: CombatLifecycleHelpers
) => void;
