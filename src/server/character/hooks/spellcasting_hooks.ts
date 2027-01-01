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
  heightened: { tag: 'Heightened', featName: 'Heighten Spell', slotAdjustment: 1 },
  cooperative: { tag: 'Cooperative', featName: 'Cooperative Spell', slotAdjustment: 0 },
  sculpted: { tag: 'Sculpted', featName: 'Sculpt Spell', slotAdjustment: 1 }
};

export interface CasterLevelModifierBooking {
  casterClassName: string | null;
  status: string;
  modifierType: ModifierType;
  valueResolver: (casterData: SpellCasterClassData, character: Readonly<ICharacter>) => number;
  onUnresolvedWarning?: (character: ICharacter) => void;
}

/**
 * Generic bonus spell-slot pool booking (used by Cleric domains, Wizard specialist /
 * Focused Specialist schools, or any other class-owned restricted slot pool).
 */
export interface SlotPoolHook {
  casterClassName: string;
  /** Pool identifier matching prepared slot headers like "level 1 - <poolKey>". */
  poolKey: string;
  /** Lowest spell level eligible for this pool (e.g. 1 for Cleric domains, 0 for Wizard specialist). */
  minSpellLevel: number;
  /** Per-level delta applied to general slots (e.g. 0 for standard, -1 for Focused Specialist). */
  generalSlotDelta: number;
  /** Number of bonus slots granted in this pool at each eligible unlocked spell level. */
  bonusSlotsPerLevel: number;
  /** Optional human-readable source label for tooltip breakdowns (e.g. "Focused Specialist", "Domain"). */
  sourceLabel?: string;
  /** Optional spell validator for prepared slots belonging to this pool. */
  validateSpell?: (spellName: string, maxAllowedBaseLevel: number) => boolean;
}

export interface SpellcastingBookingApi {
  registerMetamagic(def: MetamagicDefinition): void;
  bookCasterLevelModifier(booking: CasterLevelModifierBooking): void;
  bookSlotPool(pool: SlotPoolHook): void;
  bookCasterSubtitle(casterClassName: string, subtitle: string): void;
  bookCasterFacet(casterClassName: string, key: string, value: unknown): void;
}

class SpellcastingHookTarget implements HookTarget<SpellcastingBookingApi> {
  public readonly id = 'spellcasting';
  private _registry: HookRegistry;
  private _bookedMetamagic: MetamagicDefinition[] = [];
  private _bookedCasterLevelModifiers: CasterLevelModifierBooking[] = [];
  private _bookedSlotPools = new Map<string, Map<string, SlotPoolHook>>();
  private _bookedSubtitles = new Map<string, string[]>();
  private _bookedFacets = new Map<string, Record<string, unknown>>();
  public resolvedMetamagic: MetamagicDefinition[] = [];

  public readonly api: SpellcastingBookingApi = {
    registerMetamagic: (def) => {
      if (!this._bookedMetamagic.some(m => m.tag === def.tag)) {
        this._bookedMetamagic.push(def);
      }
    },
    bookCasterLevelModifier: (booking) => {
      this._bookedCasterLevelModifiers.push(booking);
    },
    bookSlotPool: (pool) => {
      const classKey = pool.casterClassName.toLowerCase();
      let classPools = this._bookedSlotPools.get(classKey);
      if (!classPools) {
        classPools = new Map();
        this._bookedSlotPools.set(classKey, classPools);
      }
      const poolKey = pool.poolKey.trim().toLowerCase();
      const existing = classPools.get(poolKey);
      if (!existing || pool.bonusSlotsPerLevel >= existing.bonusSlotsPerLevel) {
        classPools.set(poolKey, { ...pool, poolKey });
      }
    },
    bookCasterSubtitle: (casterClassName, subtitle) => {
      const classKey = casterClassName.toLowerCase();
      const list = this._bookedSubtitles.get(classKey) ?? [];
      if (subtitle && !list.includes(subtitle)) {
        list.push(subtitle);
      }
      this._bookedSubtitles.set(classKey, list);
    },
    bookCasterFacet: (casterClassName, key, value) => {
      const classKey = casterClassName.toLowerCase();
      const facets = this._bookedFacets.get(classKey) ?? {};
      facets[key] = value;
      this._bookedFacets.set(classKey, facets);
    }
  };

  constructor(registry: HookRegistry) {
    this._registry = registry;
  }

  public getSlotPools(casterClassName: string): SlotPoolHook[] {
    const classPools = this._bookedSlotPools.get(casterClassName.toLowerCase());
    return classPools ? Array.from(classPools.values()) : [];
  }

  public getSubtitle(casterClassName: string): string | undefined {
    const list = this._bookedSubtitles.get(casterClassName.toLowerCase());
    return list && list.length > 0 ? list.join(' · ') : undefined;
  }

  public getFacets(casterClassName: string): Record<string, unknown> {
    return { ...(this._bookedFacets.get(casterClassName.toLowerCase()) ?? {}) };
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

export function getBookedSlotPools(
  character: Readonly<ICharacter>,
  casterClassName: string
): SlotPoolHook[] {
  const target = character.hooks.getTarget(SPELLCASTING_HOOKS) as SpellcastingHookTarget | undefined;
  return target ? target.getSlotPools(casterClassName) : [];
}

export function getBookedCasterSubtitle(
  character: Readonly<ICharacter>,
  casterClassName: string
): string | undefined {
  const target = character.hooks.getTarget(SPELLCASTING_HOOKS) as SpellcastingHookTarget | undefined;
  return target ? target.getSubtitle(casterClassName) : undefined;
}

export function getBookedCasterFacets(
  character: Readonly<ICharacter>,
  casterClassName: string
): Record<string, unknown> {
  const target = character.hooks.getTarget(SPELLCASTING_HOOKS) as SpellcastingHookTarget | undefined;
  return target ? target.getFacets(casterClassName) : {};
}
