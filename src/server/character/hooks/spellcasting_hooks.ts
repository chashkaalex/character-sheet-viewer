import { ModifierType } from '../constants';
import type { ICharacter } from '../icharacter';
import { HookRegistry, HookTarget, HookToken } from './hook_registry';
import type { SpellCasterClassData } from '../spells';
import { StaticPropertyEffect } from '../state/effects';

export interface MetamagicDefinition {
  tag: string;
  featName: string;
  slotAdjustment: number;
}

export const METAMAGIC_DEFINITIONS: Record<string, MetamagicDefinition> = {
  extended: { tag: 'Extended', featName: 'Extend Spell', slotAdjustment: 1 },
  silent: { tag: 'Silent', featName: 'Silent Spell', slotAdjustment: 1 },
  still: { tag: 'Still', featName: 'Still Spell', slotAdjustment: 1 },
  enlarged: { tag: 'Enlarged', featName: 'Enlarge Spell', slotAdjustment: 1 },
  empowered: { tag: 'Empowered', featName: 'Empower Spell', slotAdjustment: 2 },
  maximized: { tag: 'Maximized', featName: 'Maximize Spell', slotAdjustment: 3 },
  widened: { tag: 'Widened', featName: 'Widen Spell', slotAdjustment: 3 },
  quickened: { tag: 'Quickened', featName: 'Quicken Spell', slotAdjustment: 4 },
  heightened: { tag: 'Heightened', featName: 'Heighten Spell', slotAdjustment: 1 }
};

export interface CasterLevelModifierBooking {
  casterClassName: string | null;
  status: string;
  modifierType: ModifierType;
  valueResolver: (casterData: SpellCasterClassData, character: Readonly<ICharacter>) => number;
  onUnresolvedWarning?: (character: ICharacter) => void;
}

export interface SpellcastingBookingApi {
  registerMetamagic(def: MetamagicDefinition): void;
  bookCasterLevelModifier(booking: CasterLevelModifierBooking): void;
}

class SpellcastingHookTarget implements HookTarget<SpellcastingBookingApi> {
  public readonly id = 'spellcasting';
  private _registry: HookRegistry;
  private _bookedMetamagic: MetamagicDefinition[] = [];
  private _bookedCasterLevelModifiers: CasterLevelModifierBooking[] = [];
  public resolvedMetamagic: MetamagicDefinition[] = [];

  public readonly api: SpellcastingBookingApi = {
    registerMetamagic: (def) => {
      if (!this._bookedMetamagic.some(m => m.tag === def.tag)) {
        this._bookedMetamagic.push(def);
      }
    },
    bookCasterLevelModifier: (booking) => {
      this._bookedCasterLevelModifiers.push(booking);
    }
  };

  constructor(registry: HookRegistry) {
    this._registry = registry;
  }

  public applyBookedCasterLevelModifiers(character: ICharacter): void {
    for (const mod of this._bookedCasterLevelModifiers) {
      if (mod.casterClassName === '*') {
        character.spellCasting.classSpellCastingData.forEach(casterData => {
          const val = mod.valueResolver(casterData, character);
          if (val !== 0) {
            casterData.level.applyEffect(
              new StaticPropertyEffect({
                status: mod.status,
                property: `casterLevel ${casterData.className}`,
                modifierType: mod.modifierType,
                value: val
              })
            );
          }
        });
      } else {
        let targetName = mod.casterClassName;
        if (!targetName && character.spellCasting.classSpellCastingData.size === 1) {
          targetName = Array.from(character.spellCasting.classSpellCastingData.keys())[0];
        }
        if (!targetName) {
          mod.onUnresolvedWarning?.(character);
          continue;
        }
        const casterData = character.spellCasting.GetSpellCasterClassData(targetName);
        if (!casterData) {
          mod.onUnresolvedWarning?.(character);
          continue;
        }
        const val = mod.valueResolver(casterData, character);
        if (val !== 0) {
          casterData.level.applyEffect(
            new StaticPropertyEffect({
              status: mod.status,
              property: `casterLevel ${targetName}`,
              modifierType: mod.modifierType,
              value: val
            })
          );
        }
      }
    }
  }

  public resolve(): void {
    this._registry.resolveNode('spellcasting:hooks', () => {
      this.resolvedMetamagic = [...this._bookedMetamagic].sort((a, b) => a.tag.localeCompare(b.tag));
    });
  }
}

export const SPELLCASTING_HOOKS: HookToken<SpellcastingBookingApi> = {
  id: 'spellcasting',
  createTarget: (registry) => new SpellcastingHookTarget(registry)
};

export function applyBookedSpellcastingModifiers(character: ICharacter): void {
  const target = character.hooks.getTarget(SPELLCASTING_HOOKS) as SpellcastingHookTarget | undefined;
  if (target) {
    target.applyBookedCasterLevelModifiers(character);
  }
}

export function getBookedMetamagicFromRegistry(character: Readonly<ICharacter>): MetamagicDefinition[] {
  const target = character.hooks.getTarget(SPELLCASTING_HOOKS) as SpellcastingHookTarget | undefined;
  if (target) {
    target.resolve();
    return target.resolvedMetamagic;
  }
  return [];
}
