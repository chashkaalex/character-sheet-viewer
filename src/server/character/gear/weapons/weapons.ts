import { ICharacter } from '@server/character/icharacter';
import { WeaponAttackBonus, WeaponDamageBonus, ModifiableProperty, currentRegistry } from '../../property';
import { ClassesData } from '../../../classes_data/classes_general_data';
import { Item } from '@server/character/gear/items/items';
import { StaticPropertyEffect } from '../../state/effects';
import { ModifierType } from '../../constants';
import type { Ability } from '../../properties/abilities/ability';
import { AdditionalDamageComponent, ParseWeaponExtraDamage, BuildRolzDamageMessage } from './weapon_extra_damage';
import { HookTarget, HookRegistry, HookToken } from '../../hooks/hook_registry';

export type WeaponMatcher = string | ((weapon: Readonly<Weapon>) => boolean);

export interface WeaponBonusBooking {
  status: string;
  modifierType?: ModifierType;
  value?: number;
  valueResolver?: (weapon: Readonly<Weapon>) => number;
}

export interface WeaponBookingApi {
  treatAsLight(matcher: WeaponMatcher, source: string, condition?: () => boolean): void;
  markAsMonkWeapon(matcher: WeaponMatcher, source: string, condition?: () => boolean): void;
  allowAttackAbility(
    matcher: WeaponMatcher,
    abilityResolver: () => Ability | undefined,
    source: string,
    condition?: (weapon: Readonly<Weapon>) => boolean
  ): void;
  bookAttackBonus(matcher: WeaponMatcher, bonus: WeaponBonusBooking): void;
  bookDamageBonus(matcher: WeaponMatcher, bonus: WeaponBonusBooking): void;
  bookImprovedCritical(matcher: WeaponMatcher, source: string): void;
  bookKeen(matcher: WeaponMatcher, source: string): void;
  bookWeaponMutation(matcher: WeaponMatcher, mutator: (weapon: Weapon) => void, source: string): void;
}

export interface UnarmedBookingApi {
  addEffectiveMonkLevels(levels: number | (() => number), source: string): void;
  addBonusMonkLevels(levels: number | (() => number), source: string): void;
  enableSuperiorNonMonkProgression(hdResolver: () => number, bonusMonkLevelsIfMonk: number, source: string): void;
  addDamageDieSteps(steps: number, source: string): void;
}

function matchesWeaponMatcher(weapon: Readonly<Weapon>, matcher: WeaponMatcher): boolean {
  if (typeof matcher === 'function') {
    return matcher(weapon);
  }
  return weapon.matchesPattern(matcher);
}

class WeaponHookTarget implements HookTarget<WeaponBookingApi> {
  public readonly id = 'weapons';
  private _registry: HookRegistry;
  private _instances: Array<{ weapon: Weapon; character: ICharacter }> = [];
  private _lightRules: Array<{ matcher: WeaponMatcher; source: string; condition?: () => boolean }> = [];
  private _monkWeaponRules: Array<{ matcher: WeaponMatcher; source: string; condition?: () => boolean }> = [];
  private _improvedCritRules: Array<{ matcher: WeaponMatcher; source: string }> = [];
  private _keenRules: Array<{ matcher: WeaponMatcher; source: string }> = [];
  private _mutationRules: Array<{ matcher: WeaponMatcher; mutator: (weapon: Weapon) => void; source: string }> = [];
  private _abilityRules: Array<{
    matcher: WeaponMatcher;
    abilityResolver: () => Ability | undefined;
    source: string;
    condition?: (weapon: Readonly<Weapon>) => boolean;
  }> = [];
  private _attackBonusRules: Array<{ matcher: WeaponMatcher; bonus: WeaponBonusBooking }> = [];
  private _damageBonusRules: Array<{ matcher: WeaponMatcher; bonus: WeaponBonusBooking }> = [];

  public readonly api: WeaponBookingApi = {
    treatAsLight: (matcher, source, condition) => {
      this._lightRules.push({ matcher, source, condition });
    },
    markAsMonkWeapon: (matcher, source, condition) => {
      this._monkWeaponRules.push({ matcher, source, condition });
    },
    allowAttackAbility: (matcher, abilityResolver, source, condition) => {
      this._abilityRules.push({ matcher, abilityResolver, source, condition });
    },
    bookAttackBonus: (matcher, bonus) => {
      this._attackBonusRules.push({ matcher, bonus });
    },
    bookDamageBonus: (matcher, bonus) => {
      this._damageBonusRules.push({ matcher, bonus });
    },
    bookImprovedCritical: (matcher, source) => {
      this._improvedCritRules.push({ matcher, source });
    },
    bookKeen: (matcher, source) => {
      this._keenRules.push({ matcher, source });
    },
    bookWeaponMutation: (matcher, mutator, source) => {
      this._mutationRules.push({ matcher, mutator, source });
    }
  };

  constructor(registry: HookRegistry) {
    this._registry = registry;
  }

  public attachWeapon(weapon: Weapon, character: ICharacter): void {
    if (!this._instances.some(entry => entry.weapon === weapon)) {
      this._instances.push({ weapon, character });
    }
  }

  public resolve(): void {
    // Stage 1: Classification facet (light overrides, monk-weapon tags, improved critical)
    this._registry.resolveNode('weapons:classification', () => {
      for (const { weapon } of this._instances) {
        weapon.resetBookedFacets();
        for (const rule of this._lightRules) {
          if ((!rule.condition || rule.condition()) && matchesWeaponMatcher(weapon, rule.matcher)) {
            weapon.isTreatedAsLight = true;
          }
        }
        for (const rule of this._monkWeaponRules) {
          if ((!rule.condition || rule.condition()) && matchesWeaponMatcher(weapon, rule.matcher)) {
            weapon.isExtraMonkWeapon = true;
          }
        }
        for (const rule of this._improvedCritRules) {
          if (matchesWeaponMatcher(weapon, rule.matcher)) {
            weapon.hasImprovedCritical = true;
          }
        }
        for (const rule of this._keenRules) {
          if (matchesWeaponMatcher(weapon, rule.matcher)) {
            weapon.isKeen = true;
          }
        }
        for (const rule of this._mutationRules) {
          if (matchesWeaponMatcher(weapon, rule.matcher)) {
            rule.mutator(weapon);
          }
        }
      }
    });

    // Stage 2: Base Damage Progression & Size Scaling facet
    this._registry.resolveNode('weapons:progression', () => {
      for (const { weapon, character } of this._instances) {
        weapon.calculateWeaponStats(character);
      }
    });

    // Stage 3: Attack Ability & Bonus Modifiers facet
    this._registry.resolveNode('weapons:bonuses', () => {
      for (const { weapon, character } of this._instances) {
        for (const rule of this._abilityRules) {
          if ((!rule.condition || rule.condition(weapon)) && matchesWeaponMatcher(weapon, rule.matcher)) {
            const candidate = rule.abilityResolver();
            if (candidate) {
              weapon.allowAttackAbility(candidate);
            }
          }
        }
        for (const rule of this._attackBonusRules) {
          if (matchesWeaponMatcher(weapon, rule.matcher)) {
            const val = rule.bonus.valueResolver ? rule.bonus.valueResolver(weapon) : (rule.bonus.value ?? 0);
            if (val !== 0) {
              weapon.featAttackBonus.applyEffect(
                new StaticPropertyEffect({
                  status: rule.bonus.status,
                  property: 'featAttackBonus',
                  modifierType: rule.bonus.modifierType ?? 'Generic',
                  value: val
                })
              );
            }
          }
        }
        for (const rule of this._damageBonusRules) {
          if (matchesWeaponMatcher(weapon, rule.matcher)) {
            const val = rule.bonus.valueResolver ? rule.bonus.valueResolver(weapon) : (rule.bonus.value ?? 0);
            if (val !== 0) {
              weapon.featDamageBonus.applyEffect(
                new StaticPropertyEffect({
                  status: rule.bonus.status,
                  property: 'featDamageBonus',
                  modifierType: rule.bonus.modifierType ?? 'Generic',
                  value: val
                })
              );
            }
          }
        }
        weapon.calculateBonuses(character);
      }
    });
  }
}

class UnarmedHookTarget implements HookTarget<UnarmedBookingApi> {
  public readonly id = 'unarmed';
  private _registry: HookRegistry;
  private _monkLevelEntries: Array<number | (() => number)> = [];
  private _bonusMonkLevelEntries: Array<number | (() => number)> = [];
  private _superiorNonMonk: { hdResolver: () => number; bonusMonkLevelsIfMonk: number } | null = null;
  private _dieSteps = 0;

  public resolvedMonkLevels = 0;
  public resolvedBonusMonkLevels = 0;
  public hasSuperiorProgression = false;
  public superiorNonMonkHd = 1;
  public superiorMonkBonusLevels = 0;
  public extraDieSteps = 0;

  public readonly api: UnarmedBookingApi = {
    addEffectiveMonkLevels: (levels) => {
      this._monkLevelEntries.push(levels);
    },
    addBonusMonkLevels: (levels) => {
      this._bonusMonkLevelEntries.push(levels);
    },
    enableSuperiorNonMonkProgression: (hdResolver, bonusMonkLevelsIfMonk) => {
      this._superiorNonMonk = { hdResolver, bonusMonkLevelsIfMonk };
    },
    addDamageDieSteps: (steps) => {
      this._dieSteps += steps;
    }
  };

  constructor(registry: HookRegistry) {
    this._registry = registry;
  }

  public resolve(): void {
    this._registry.resolveNode('unarmed:profile', () => {
      this.resolvedMonkLevels = this._monkLevelEntries.reduce<number>(
        (sum, entry) => sum + (typeof entry === 'function' ? entry() : entry),
        0
      );
      this.resolvedBonusMonkLevels = this._bonusMonkLevelEntries.reduce<number>(
        (sum, entry) => sum + (typeof entry === 'function' ? entry() : entry),
        0
      );
      this.hasSuperiorProgression = this._superiorNonMonk !== null;
      this.superiorNonMonkHd = this._superiorNonMonk ? this._superiorNonMonk.hdResolver() : 1;
      this.superiorMonkBonusLevels = this._superiorNonMonk ? this._superiorNonMonk.bonusMonkLevelsIfMonk : 0;
      this.extraDieSteps = this._dieSteps;
    });
  }
}

export const WEAPON_HOOKS: HookToken<WeaponBookingApi> = {
  id: 'weapons',
  createTarget: (registry) => new WeaponHookTarget(registry)
};

export const UNARMED_HOOKS: HookToken<UnarmedBookingApi> = {
  id: 'unarmed',
  createTarget: (registry) => new UnarmedHookTarget(registry)
};

export interface WeaponData {
  range: 'Melee' | 'Ranged';
  encumbrance: 'Light' | 'One-Handed' | 'Two-Handed' | 'ranged';
  damage: string;
  critical: string;
  rangeIncrement?: number;
  weight: number;
}

export const WeaponsData = new Map<string, WeaponData>();

// Simple Melee Weapons (PHB Table 7-5)
WeaponsData.set('Gauntlet', { range: 'Melee', encumbrance: 'Light', damage: '1d3', critical: 'x2', weight: 1 });
WeaponsData.set('Unarmed', { range: 'Melee', encumbrance: 'Light', damage: '1d3', critical: 'x2', weight: 0 });
WeaponsData.set('Punching Dagger', { range: 'Melee', encumbrance: 'Light', damage: '1d4', critical: 'x3', weight: 1 });
WeaponsData.set('Dagger', { range: 'Melee', encumbrance: 'Light', damage: '1d4', critical: '19-20/x2', rangeIncrement: 10, weight: 1 });
WeaponsData.set('Mace', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x2', weight: 4 });
WeaponsData.set('Sickle', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x2', weight: 2 });
WeaponsData.set('Club', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d6', critical: 'x2', rangeIncrement: 10, weight: 3 });
WeaponsData.set('Heavy Mace', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: 'x2', weight: 8 });
WeaponsData.set('Morningstar', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: 'x2', weight: 6 });
WeaponsData.set('Short Spear', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d6', critical: 'x2', rangeIncrement: 20, weight: 3 });
WeaponsData.set('Shortspear', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d6', critical: 'x2', rangeIncrement: 20, weight: 3 });
WeaponsData.set('Long Spear', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d8', critical: 'x3', weight: 9 });
WeaponsData.set('Longspear', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d8', critical: 'x3', weight: 9 });
WeaponsData.set('Quarterstaff', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d6', critical: 'x2', weight: 4 });
WeaponsData.set('Spear', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d8', critical: 'x3', rangeIncrement: 20, weight: 6 });

// Simple Ranged Weapons
WeaponsData.set('Light Crossbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d8', critical: '19-20/x2', rangeIncrement: 80, weight: 4 });
WeaponsData.set('Light Coil Crossbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d8', critical: '19-20/x2', rangeIncrement: 80, weight: 4 });
WeaponsData.set('Heavy Crossbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d10', critical: '19-20/x2', rangeIncrement: 120, weight: 8 });
WeaponsData.set('Dart', { range: 'Ranged', encumbrance: 'ranged', damage: '1d4', critical: 'x2', rangeIncrement: 20, weight: 0.5 });
WeaponsData.set('Javelin', { range: 'Ranged', encumbrance: 'ranged', damage: '1d6', critical: 'x2', rangeIncrement: 30, weight: 2 });
WeaponsData.set('Sling', { range: 'Ranged', encumbrance: 'ranged', damage: '1d4', critical: 'x2', rangeIncrement: 50, weight: 0 });

// Martial Melee Weapons
WeaponsData.set('Throwing Axe', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x2', rangeIncrement: 10, weight: 2 });
WeaponsData.set('Light Hammer', { range: 'Melee', encumbrance: 'Light', damage: '1d4', critical: 'x2', rangeIncrement: 20, weight: 2 });
WeaponsData.set('Handaxe', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x3', weight: 3 });
WeaponsData.set('Kukri', { range: 'Melee', encumbrance: 'Light', damage: '1d4', critical: '18-20/x2', weight: 2 });
WeaponsData.set('Light Pick', { range: 'Melee', encumbrance: 'Light', damage: '1d4', critical: 'x4', weight: 3 });
WeaponsData.set('Sap', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x2', weight: 2 });
WeaponsData.set('Light Shield', { range: 'Melee', encumbrance: 'Light', damage: '1d3', critical: 'x2', weight: 6 });
WeaponsData.set('Spiked Armour', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x2', weight: 10 });
WeaponsData.set('Light Spiked Shield', { range: 'Melee', encumbrance: 'Light', damage: '1d4', critical: 'x2', weight: 7 });
WeaponsData.set('Short Sword', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: '19-20/x2', weight: 2 });
WeaponsData.set('Battleaxe', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: 'x3', weight: 6 });
WeaponsData.set('Flail', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: 'x2', weight: 5 });
WeaponsData.set('Longsword', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: '19-20/x2', weight: 4 });
WeaponsData.set('Pick', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d6', critical: 'x4', weight: 6 });
WeaponsData.set('Heavy Pick', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d6', critical: 'x4', weight: 6 });
WeaponsData.set('Rapier', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d6', critical: '18-20/x2', weight: 2 });
WeaponsData.set('Scimitar', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d6', critical: '18-20/x2', weight: 4 });
WeaponsData.set('Heavy Shield', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d4', critical: 'x2', weight: 10 });
WeaponsData.set('Heavy Spiked Shield', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d6', critical: 'x2', weight: 15 });
WeaponsData.set('Trident', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: 'x2', rangeIncrement: 10, weight: 4 });
WeaponsData.set('Warhammer', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: 'x3', weight: 5 });
WeaponsData.set('Falchion', { range: 'Melee', encumbrance: 'Two-Handed', damage: '2d4', critical: '18-20/x2', weight: 8 });
WeaponsData.set('Glaive', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d10', critical: 'x3', weight: 10 });
WeaponsData.set('Greataxe', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d12', critical: 'x3', weight: 12 });
WeaponsData.set('Greatclub', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d10', critical: 'x2', weight: 8 });
WeaponsData.set('Heavy Flail', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d10', critical: '19-20/x2', weight: 10 });
WeaponsData.set('Greatsword', { range: 'Melee', encumbrance: 'Two-Handed', damage: '2d6', critical: '19-20/x2', weight: 8 });
WeaponsData.set('Guisarme', { range: 'Melee', encumbrance: 'Two-Handed', damage: '2d4', critical: 'x3', weight: 12 });
WeaponsData.set('Halberd', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d10', critical: 'x3', weight: 12 });
WeaponsData.set('Lance', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d8', critical: 'x3', weight: 10 });
WeaponsData.set('Ranseur', { range: 'Melee', encumbrance: 'Two-Handed', damage: '2d4', critical: 'x3', weight: 12 });
WeaponsData.set('Scythe', { range: 'Melee', encumbrance: 'Two-Handed', damage: '2d4', critical: 'x4', weight: 10 });

// Martial Ranged Weapons
WeaponsData.set('Longbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d8', critical: 'x3', rangeIncrement: 100, weight: 3 });
WeaponsData.set('Long Bow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d8', critical: 'x3', rangeIncrement: 100, weight: 3 });
WeaponsData.set('Composite Longbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d8', critical: 'x3', rangeIncrement: 110, weight: 3 });
WeaponsData.set('Composite Long Bow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d8', critical: 'x3', rangeIncrement: 110, weight: 3 });
WeaponsData.set('Elvencraft Longbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d8', critical: 'x3', rangeIncrement: 100, weight: 3 });
WeaponsData.set('Composite Elvencraft Longbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d8', critical: 'x3', rangeIncrement: 110, weight: 3 });
WeaponsData.set('Shortbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d6', critical: 'x3', rangeIncrement: 60, weight: 2 });
WeaponsData.set('Short Bow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d6', critical: 'x3', rangeIncrement: 60, weight: 2 });
WeaponsData.set('Composite Shortbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d6', critical: 'x3', rangeIncrement: 70, weight: 2 });
WeaponsData.set('Composite Short Bow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d6', critical: 'x3', rangeIncrement: 70, weight: 2 });

// Exotic Melee Weapons
WeaponsData.set('Kama', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x2', weight: 2 });
WeaponsData.set('Kusarigama', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x2', weight: 3 });
WeaponsData.set('Nunchaku', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x2', weight: 2 });
WeaponsData.set('Sai', { range: 'Melee', encumbrance: 'Light', damage: '1d4', critical: 'x2', weight: 1 });
WeaponsData.set('Siangham', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x2', weight: 1 });
WeaponsData.set('Bastard Sword', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d10', critical: '19-20/x2', weight: 6 });
WeaponsData.set('Dwarven Waraxe', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d10', critical: 'x3', weight: 8 });
WeaponsData.set('Waraxe', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d10', critical: 'x3', weight: 8 });
WeaponsData.set('Great Scimitar', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: '18-20/x2', weight: 8 });
WeaponsData.set('Eagle\'s Claw', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: '18-20/x2', weight: 2 });
WeaponsData.set('Fingerblade', { range: 'Melee', encumbrance: 'Light', damage: '1d6', critical: 'x3', weight: 0.5 });
WeaponsData.set('Thinblade', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: '18-20/x2', weight: 3 });
WeaponsData.set('Elven Thinblade', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d8', critical: '18-20/x2', weight: 3 });
WeaponsData.set('Whip', { range: 'Melee', encumbrance: 'One-Handed', damage: '1d3', critical: 'x2', weight: 2 });
WeaponsData.set('Orc Axe', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d12', critical: 'x3', weight: 15 });
WeaponsData.set('Spiked Chain', { range: 'Melee', encumbrance: 'Two-Handed', damage: '2d4', critical: 'x2', weight: 10 });
WeaponsData.set('Dire Flail', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d8/1d8', critical: 'x2', weight: 10 });
WeaponsData.set('Gnome Hammer', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d8', critical: 'x3', weight: 6 });
WeaponsData.set('Two-bladed Sword', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d8', critical: '19-20/x2', weight: 10 });
WeaponsData.set('Dwarven Urgrosh', { range: 'Melee', encumbrance: 'Two-Handed', damage: '1d8', critical: 'x3', weight: 12 });

// Exotic Ranged Weapons
WeaponsData.set('Bolas', { range: 'Ranged', encumbrance: 'ranged', damage: '1d2', critical: 'x2', rangeIncrement: 10, weight: 2 });
WeaponsData.set('Hand Crossbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d4', critical: '19-20/x2', rangeIncrement: 30, weight: 2 });
WeaponsData.set('Repeating Heavy Crossbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d10', critical: '19-20/x2', rangeIncrement: 120, weight: 12 });
WeaponsData.set('Repeating Light Crossbow', { range: 'Ranged', encumbrance: 'ranged', damage: '1d8', critical: '19-20/x2', rangeIncrement: 80, weight: 6 });
WeaponsData.set('Net', { range: 'Ranged', encumbrance: 'ranged', damage: '—', critical: '—', rangeIncrement: 10, weight: 6 });
WeaponsData.set('Shuriken', { range: 'Ranged', encumbrance: 'ranged', damage: '1d2', critical: 'x2', rangeIncrement: 10, weight: 0.1 });
WeaponsData.set('Desert Throwing Knife', { range: 'Ranged', encumbrance: 'ranged', damage: '1d6', critical: '19-20/x2', rangeIncrement: 15, weight: 1 });
WeaponsData.set('Throwing Knife', { range: 'Ranged', encumbrance: 'ranged', damage: '1d6', critical: '19-20/x2', rangeIncrement: 15, weight: 1 });

export interface CustomWeaponData {
  damage?: string;
  critical?: string;
  damageBonusFromWeapon?: number;
  rangeIncrement?: number;
  range?: 'Melee' | 'Ranged';
  encumbrance?: 'Light' | 'One-Handed' | 'Two-Handed' | 'ranged';
}

export const CustomWeapons = new Map<string, CustomWeaponData>([
  ['Short Sword (Green Dragon Bone)', { damage: '1d6', critical: '19-20/x2', damageBonusFromWeapon: 2 }],
  ['Flaming +1 Composite Longbow +5 Str', { damage: '1d8', critical: 'x3', range: 'Ranged', encumbrance: 'ranged', rangeIncrement: 110 }],
  ['Frost Waraxe +1 (Dwarvencraft)', { damage: '1d10', critical: 'x3', range: 'Melee', encumbrance: 'One-Handed' }],
  ['Light Purple Mournlode Mace (Magic+1)', { damage: '1d6', critical: 'x2' }],
  ['Heavy mace +2 (each blade in a shape of dragon)', { damage: '1d8', critical: 'x2' }]
]);

const specialWeaponMaterials = [
  'Adamantine',
  'Darkwood',
  'Dragonhide',
  'Cold Iron',
  'Mithral',
  'Silver',
  'Alchemical Silver'
];

export interface SpecialMaterialResult {
  material: string | null;
  name: string;
}

export function GetSpecialWeaponMaterial(name: string): SpecialMaterialResult {
  for (const material of specialWeaponMaterials) {
    if (name.includes(material)) {
      return { material: material, name: name.replace(material, '').trim() };
    }
  }
  return { material: null, name: name };
}

export function FindWeaponBaseName(fullName: string): string | null {
  // Truncate at '(' to get the basic name
  const basicName = fullName.split('(')[0].trim();
  const lowerBasic = basicName.toLowerCase();

  // 1. Direct match (case-insensitive)
  for (const baseName of WeaponsData.keys()) {
    if (baseName.toLowerCase() === lowerBasic) {
      return baseName;
    }
  }

  // 2. Substring match (case-insensitive) with word boundaries
  const sortedNames = Array.from(WeaponsData.keys()).sort((a, b) => b.length - a.length);
  for (const baseName of sortedNames) {
    const escaped = baseName.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`);
    if (regex.test(lowerBasic)) {
      return baseName;
    }
  }
  return null;
}

export function GetBaseWeaponWeight(fullName: string): number | null {
  const baseName = FindWeaponBaseName(fullName);
  if (baseName) {
    const data = WeaponsData.get(baseName);
    if (data && typeof data.weight === 'number') {
      return data.weight;
    }
  }
  return null;
}

export function IsAWeapon(name: string): boolean {
  const basicName = name.split('(')[0].trim();
  if (FindWeaponBaseName(basicName) !== null) return true;

  for (const customKey of CustomWeapons.keys()) {
    const customBasic = customKey.split('(')[0].trim();
    if (customKey === name || customBasic === basicName) {
      return true;
    }
  }
  return false;
}

export function doubleThreatRange(crit: string): string {
  if (!crit || crit === '—') return crit;
  const rangeMatch = crit.match(/(\d+)-(\d+)/);
  const multiplierMatch = crit.match(/[xX](\d+)/);
  const multiplier = multiplierMatch ? multiplierMatch[1] : '2';

  let low = 20;
  let high = 20;
  if (rangeMatch) {
    low = parseInt(rangeMatch[1], 10);
    high = parseInt(rangeMatch[2], 10);
  }
  const span = Math.max(1, high - low + 1);
  const newSpan = span * 2;
  const newLow = Math.max(2, high - newSpan + 1);
  return `${newLow}-${high}/x${multiplier}`;
}

export class Weapon {
  public name: string;
  public baseName: string | null;
  public rangeType: 'Melee' | 'Ranged' = 'Melee';
  public fullAttack?: any;
  public encumbrance: 'Light' | 'One-Handed' | 'Two-Handed' | 'ranged' = 'Light';
  public enhancement: number = 0;
  public isMasterwork: boolean = false;
  public isPreferred: boolean = false;
  public isPreferredOffHand: boolean = false;
  public isKeen: boolean = false;
  public hasImprovedCritical: boolean = false;
  public isTwoHandedWield: boolean = false;
  public isTreatedAsLight: boolean = false;
  public isExtraMonkWeapon: boolean = false;
  protected _allowedAttackAbilities: Ability[] = [];
  public bonusMonkLevels: number = 0;
  public baseDamage: string = '1d3';
  public damage: string = '1d3';
  public damageBonusFromWeapon: number = 0;
  public baseCritical: string = 'x2';
  public critical: string = 'x2';
  public range: number = 0;
  public weight: number = 0;
  public attackBonus!: WeaponAttackBonus;
  public damageBonus!: WeaponDamageBonus;
  public featAttackBonus: ModifiableProperty = new ModifiableProperty(0);
  public featDamageBonus: ModifiableProperty = new ModifiableProperty(0);
  public additionalDamages: AdditionalDamageComponent[] = [];
  public additionalDamageFormula: string = '';
  public additionalDamageWarning: string | null = null;

  public get isEffectiveLight(): boolean {
    return this.encumbrance === 'Light' || this.isTreatedAsLight;
  }

  public get isFinessable(): boolean {
    const finesseBaseNames = ['Rapier', 'Whip', 'Spiked Chain', 'Unarmed', 'Thinblade', 'Elven Thinblade'];
    return this.isEffectiveLight || Boolean(this.baseName && finesseBaseNames.includes(this.baseName));
  }

  public allowAttackAbility(ability: Ability): void {
    if (!this._allowedAttackAbilities.includes(ability)) {
      this._allowedAttackAbilities.push(ability);
    }
  }

  public resetBookedFacets(): void {
    this.isTreatedAsLight = false;
    this.isExtraMonkWeapon = false;
    this._allowedAttackAbilities = [];
    this.featAttackBonus = new ModifiableProperty(0);
    this.featDamageBonus = new ModifiableProperty(0);
  }

  public get atkValue(): string {
    return this.attackBonus ? `${this.attackBonus.bonus}` : '';
  }

  /**
   * Returns true if attacking with this weapon requires both hands
   * (two-handed melee weapons, weapons explicitly wielded two-handed, and bows).
   */
  public get requiresTwoHands(): boolean {
    if (this.encumbrance === 'Two-Handed' || this.isTwoHandedWield) {
      return true;
    }
    if (this.rangeType === 'Ranged') {
      const target = (this.baseName || this.name).toLowerCase();
      if (!target.includes('crossbow') && /\bbow\b|longbow|shortbow/.test(target)) {
        return true;
      }
    }
    return false;
  }

  public get dmgValue(): string {
    if (!this.damageBonus) return '';
    const dice = (this.damage || '1d3').split(' ')[0];
    const dmgBonusSign = this.damageBonus.bonus >= 0 ? '+' : '-';
    const absoluteDmgBonus = Math.abs(this.damageBonus.bonus);
    let damageDisplay = `${dice} ${dmgBonusSign} ${absoluteDmgBonus}`;
    if (this.additionalDamageFormula) {
      damageDisplay = `${damageDisplay} ${this.additionalDamageFormula}`;
    }
    return damageDisplay;
  }

  public get critValue(): string {
    const baseCrit = this.critical || 'x2';
    const effectiveCrit = (this.isKeen || this.hasImprovedCritical) ? doubleThreatRange(baseCrit) : baseCrit;
    const rangeMatch = effectiveCrit.match(/(\d+-\d+)/);
    const range = rangeMatch ? rangeMatch[1] : '';
    const multiplierMatch = effectiveCrit.match(/[xX](\d+)/);
    const multiplier = multiplierMatch ? multiplierMatch[1] : '2';
    return range ? `${range}X${multiplier}` : `X${multiplier}`;
  }

  public get rolzDmgRollMessage(): string {
    if (!this.damageBonus) return '';
    const dice = (this.damage || '1d3').split(' ')[0];
    return BuildRolzDamageMessage(this.name, dice, this.damageBonus.bonus, this.additionalDamages);
  }

  public get atkPartString(): string {
    return this.attackBonus ? `Attack: ${this.atkValue}` : '';
  }

  public get dmgPartString(): string {
    return this.damageBonus ? `Damage: ${this.dmgValue}` : '';
  }

  public get statsString(): string {
    if (!this.attackBonus || !this.damageBonus) return '';
    return `${this.atkPartString} ${this.dmgPartString} Crit. ${this.critValue}`;
  }

  constructor(name: string, description: string, weight: number, character: ICharacter) {
    // Reconstruct the full weapon name if notes are in description parentheses
    let fullName = name;
    if (description) {
      // In description, first parentheses content is stripped of leading/trailing parens by ParseItemsLine
      // but if there are multiple parens, description looks like: "Green Dragon Bone) (+1, 1d6..."
      const splitDesc = description.split(/\)\s*\(/);
      if (splitDesc.length > 1) {
        const notes = splitDesc[0].trim();
        if (!notes.match(/^[+\d]/) || notes.match(/^\+\d+\s*Str\b/i) || notes.match(/^2h$/i)) {
          fullName = `${name} (${notes})`;
        }
      } else {
        // If there's no split (single parenthesis block in the original line)
        if ((!description.match(/^[+\d]/) || description.match(/^2h$/i)) && !description.includes(',')) {
          fullName = `${name} (${description})`;
        }
      }
    }

    this.name = fullName;

    // Parse clean basic name (truncate at first '(')
    const basicName = fullName.split('(')[0].trim();
    this.baseName = FindWeaponBaseName(basicName);

    // If the base category isn't recognized and it's not a custom weapon, warn and return
    const isCustom = CustomWeapons.has(fullName) || CustomWeapons.has(basicName);
    if (!this.baseName && !isCustom) {
      console.warn(`Could not find weapon data for weapon: ${name}`);
      return;
    }

    // 1. Load standard values if baseName is recognized
    let weaponData: WeaponData | null = null;
    if (this.baseName) {
      weaponData = WeaponsData.get(this.baseName) || null;
    }

    let defaultDamage = '1d3';
    let defaultCritical = 'x2';
    let defaultRange = 0;
    let defaultDamageBonus = 0;

    if (weaponData) {
      this.rangeType = weaponData.range;
      this.encumbrance = weaponData.encumbrance;
      defaultDamage = weaponData.damage;
      defaultCritical = weaponData.critical;
      defaultRange = weaponData.rangeIncrement || 0;
    }

    // 2. Override with custom weapon template if found in library
    const customData = CustomWeapons.get(fullName) || CustomWeapons.get(basicName);
    if (customData) {
      if (customData.range) this.rangeType = customData.range;
      if (customData.encumbrance) this.encumbrance = customData.encumbrance;
      if (customData.damage) defaultDamage = customData.damage;
      if (customData.critical) defaultCritical = customData.critical;
      if (customData.rangeIncrement !== undefined) defaultRange = customData.rangeIncrement;
      if (customData.damageBonusFromWeapon !== undefined) defaultDamageBonus = customData.damageBonusFromWeapon;
    }

    this.baseDamage = defaultDamage;
    this.damage = defaultDamage;
    this.baseCritical = defaultCritical;
    this.critical = defaultCritical;
    this.range = defaultRange;
    this.damageBonusFromWeapon = defaultDamageBonus;
    this.weight = weight || 0;
    this.isKeen = /\bkeen\b/i.test(fullName) || (description ? /\bkeen\b/i.test(description) : false);
    this.isTwoHandedWield = /\b(?:2h|two-handed)\b/i.test(fullName) || (description ? /\b(?:2h|two-handed)\b/i.test(description) : false);

    // 3. Parse enhancement bonus (+1, +2, etc.) from name (including basicName) or description
    // We use a negative lookahead to avoid matching non-weapon enhancement bonuses (e.g. "+2 to Trip", "+5 Str", "+2 resistance")
    const enhancementRegex = /\+(\d+)(?!\s*(?:str|dex|con|int|wis|cha|strength|dexterity|constitution|intelligence|wisdom|charisma|ability|to|ac|hp|saves|save|resistance|deflection|dodge|shield|natural|armor|bab|initiative|speed|ft|feet|reach|inch|inches|meter|meters|bonus|modifier|on|against))/i;
    const nameEnhancementMatch = fullName.match(enhancementRegex);
    const descEnhancementMatch = description ? description.match(enhancementRegex) : null;
    this.isMasterwork = /\bmasterwork\b/i.test(fullName) || (description ? /\bmasterwork\b/i.test(description) : false);

    if (nameEnhancementMatch) {
      this.enhancement = parseInt(nameEnhancementMatch[1]);
    } else if (!this.isMasterwork && descEnhancementMatch) {
      this.enhancement = parseInt(descEnhancementMatch[1]);
    }

    const extraResult = ParseWeaponExtraDamage(fullName, description);
    this.additionalDamages = extraResult.additionalDamages;
    this.additionalDamageFormula = extraResult.formulaString;
    this.additionalDamageWarning = extraResult.warning;

    if (this.additionalDamageWarning && character && character.parseWarnings) {
      if (!character.parseWarnings.includes(this.additionalDamageWarning)) {
        character.parseWarnings.push(this.additionalDamageWarning);
      }
    }

    this.parseDescription(description);

    if (character && character.hooks) {
      const target = character.hooks.ensureTarget(WEAPON_HOOKS) as WeaponHookTarget;
      target.attachWeapon(this, character);
      if (character.hooks.phase !== 'BOOKING') {
        this.calculateWeaponStats(character);
        this.calculateBonuses(character);
      }
    } else {
      this.calculateWeaponStats(character);
      this.calculateBonuses(character);
    }

    if (currentRegistry) {
      currentRegistry.registerItem(this);
    }
  }

  public matchesPattern(pattern: string): boolean {
    const patternLower = pattern.trim().toLowerCase();
    if (!patternLower) return true;
    const singularPattern = patternLower.endsWith('s') && patternLower.length > 3
      ? patternLower.slice(0, -1)
      : patternLower;
    const nameLower = this.name.toLowerCase();
    const baseLower = this.baseName ? this.baseName.toLowerCase() : '';
    return nameLower.includes(patternLower) ||
      (baseLower !== '' && baseLower.includes(patternLower)) ||
      nameLower.includes(singularPattern) ||
      (baseLower !== '' && baseLower.includes(singularPattern));
  }

  parseDescription(description: string): void {
    if (description) {
      // Range increment override/fallback: matches 'range 80' or '80’'
      const rangeMatch = description.match(/range\s*(\d+)/i) || description.match(/(\d+)\s*’/);
      if (rangeMatch) this.range = parseInt(rangeMatch[1]);

      // Critical range/multiplier override: matches '18-20x3', '18-20/x2', '/19-20', or '/x3'
      const critRangeMultMatch = description.match(/(\d+-\d+)\s*\/?\s*[xX](\d+)/);
      const critRangeOnlyMatch = description.match(/\/\s*(\d+-\d+)(?!\s*\/?\s*[xX]\d+)/);
      const critMultOnlyMatch = description.match(/\/\s*[xX](\d+)/);
      if (critRangeMultMatch) {
        this.critical = `${critRangeMultMatch[1]}/x${critRangeMultMatch[2]}`;
      } else if (critRangeOnlyMatch) {
        this.critical = `${critRangeOnlyMatch[1]}/x2`;
      } else if (critMultOnlyMatch) {
        this.critical = `x${critMultOnlyMatch[1]}`;
      }
    }
  }

  calculateWeaponStats(character: ICharacter): void {
    if (!character || !character.size) return;
    const sizeStep = character.size.currentSize.bonus / 4;
    this.damage = scaleWeaponDamage(this.baseDamage, sizeStep);
  }

  calculateBonuses(character: ICharacter): void {
    const weaponAttackAbilityName: 'Str' | 'Dex' = this.rangeType === 'Melee' ? 'Str' : 'Dex';
    const weaponAttackAbility = character.abilities[weaponAttackAbilityName];
    const weaponDamageAbility: any = this.rangeType === 'Melee' ? character.abilities['Str'] : null;

    const attackEnhancement = this.enhancement > 0 ? this.enhancement : (this.isMasterwork ? 1 : 0);
    const rangeAtkBonus = (this.rangeType === 'Melee' ? character.meleeAttackBonus : character.rangedAttackBonus) || new ModifiableProperty(0);
    const rangeDmgBonus = (this.rangeType === 'Melee' ? character.meleeDamageBonus : character.rangedDamageBonus) || new ModifiableProperty(0);
    this.attackBonus = new WeaponAttackBonus(
      character.bab,
      weaponAttackAbility,
      character.size,
      attackEnhancement,
      this.featAttackBonus,
      character.attackBonus,
      rangeAtkBonus
    );
    this.damageBonus = new WeaponDamageBonus(
      weaponDamageAbility,
      character.damageBonus,
      this.damageBonusFromWeapon + this.enhancement,
      this.featDamageBonus,
      rangeDmgBonus
    );
  }

  public isMonkWeapon(): boolean {
    if (this.isExtraMonkWeapon) return true;
    const monkWeapons = ['unarmed', 'kama', 'nunchaku', 'sai', 'siangham', 'quarterstaff', 'kusarigama'];
    const nameLower = this.name.toLowerCase();
    const baseLower = this.baseName ? this.baseName.toLowerCase() : '';
    return monkWeapons.some(mw => nameLower.includes(mw) || baseLower.includes(mw));
  }
}

export class MeleeWeapon extends Weapon {
  public override rangeType: 'Melee' = 'Melee';

  constructor(name: string, description: string, weight: number, character: ICharacter) {
    super(name, description, weight, character);
    this.rangeType = 'Melee';
    if (!character?.hooks || character.hooks.phase !== 'BOOKING') {
      this.calculateBonuses(character);
    }
  }

  public override calculateBonuses(character: ICharacter): void {
    if (!character || !character.abilities) return;
    let weaponAttackAbility = character.abilities['Str'];
    for (const candidate of this._allowedAttackAbilities) {
      if (candidate && weaponAttackAbility && candidate.modifier > weaponAttackAbility.modifier) {
        weaponAttackAbility = candidate;
      }
    }

    const weaponDamageAbility = character.abilities['Str'];
    const attackEnhancement = this.enhancement > 0 ? this.enhancement : (this.isMasterwork ? 1 : 0);
    const isDoubleOrQuarterstaff = this.baseName === 'Quarterstaff' || this.baseDamage.includes('/');
    const usesTwoHandedStr = (this.encumbrance === 'Two-Handed' && !isDoubleOrQuarterstaff) || this.isTwoHandedWield;
    const strMultiplier = usesTwoHandedStr ? 1.5 : 1;

    this.attackBonus = new WeaponAttackBonus(
      character.bab,
      weaponAttackAbility,
      character.size,
      attackEnhancement,
      this.featAttackBonus,
      character.attackBonus,
      character.meleeAttackBonus
    );
    this.damageBonus = new WeaponDamageBonus(
      weaponDamageAbility,
      character.damageBonus,
      this.damageBonusFromWeapon + this.enhancement,
      this.featDamageBonus,
      character.meleeDamageBonus,
      strMultiplier
    );
  }

  public isEligibleForTwf(): boolean {
    return this.encumbrance !== 'Two-Handed';
  }
}

export class RangedWeapon extends Weapon {
  public override rangeType: 'Ranged' = 'Ranged';

  constructor(name: string, description: string, weight: number, character: ICharacter) {
    super(name, description, weight, character);
    this.rangeType = 'Ranged';
    if (!character?.hooks || character.hooks.phase !== 'BOOKING') {
      this.calculateBonuses(character);
    }
  }

  public override calculateBonuses(character: ICharacter): void {
    if (!character || !character.abilities) return;
    const weaponAttackAbility = character.abilities['Dex'];
    let weaponDamageAbility: any = null;

    // Composite bows add Strength to damage (capped at rating in name if rating exists)
    const isComposite = this.baseName && this.baseName.toLowerCase().includes('composite');
    if (isComposite) {
      const strAbility = character.abilities['Str'];
      if (strAbility) {
        const compositeStrMatch = this.name.match(/\+(\d+)\s*Str/i);
        const strRating = compositeStrMatch ? parseInt(compositeStrMatch[1]) : 0;
        const getCappedModifier = () => strRating > 0 ? Math.min(strAbility.modifier, strRating) : strAbility.modifier;

        const compositeAbility = Object.create(strAbility);
        Object.defineProperty(compositeAbility, 'modifier', {
          get: () => getCappedModifier()
        });
        Object.defineProperty(compositeAbility, 'ModifierString', {
          get: () => `${getCappedModifier()} Str modifier (composite capped)`
        });
        weaponDamageAbility = compositeAbility;
      }
    }

    const attackEnhancement = this.enhancement > 0 ? this.enhancement : (this.isMasterwork ? 1 : 0);
    this.attackBonus = new WeaponAttackBonus(
      character.bab,
      weaponAttackAbility,
      character.size,
      attackEnhancement,
      this.featAttackBonus,
      character.attackBonus,
      character.rangedAttackBonus
    );
    this.damageBonus = new WeaponDamageBonus(
      weaponDamageAbility,
      character.damageBonus,
      this.damageBonusFromWeapon + this.enhancement,
      this.featDamageBonus,
      character.rangedDamageBonus
    );
  }
}

export function ResolveWeaponRangeType(fullName: string): 'Melee' | 'Ranged' {
  const basicName = fullName.split('(')[0].trim();
  const baseName = FindWeaponBaseName(basicName);
  let rangeType: 'Melee' | 'Ranged' = 'Melee';
  if (baseName) {
    const weaponData = WeaponsData.get(baseName);
    if (weaponData) rangeType = weaponData.range;
  }
  const customData = CustomWeapons.get(fullName) || CustomWeapons.get(basicName);
  if (customData && customData.range) {
    rangeType = customData.range;
  }
  return rangeType;
}

export function CreateWeapon(name: string, description: string, weight: number, character: ICharacter): MeleeWeapon | RangedWeapon {
  let fullName = name;
  if (description) {
    const splitDesc = description.split(/\)\s*\(/);
    if (splitDesc.length > 1) {
      const notes = splitDesc[0].trim();
      if (!notes.match(/^[+\d]/) || notes.match(/^\+\d+\s*Str\b/i) || notes.match(/^2h$/i)) {
        fullName = `${name} (${notes})`;
      }
    } else if ((!description.match(/^[+\d]/) || description.match(/^2h$/i)) && !description.includes(',')) {
      fullName = `${name} (${description})`;
    }
  }
  const rangeType = ResolveWeaponRangeType(fullName);
  return rangeType === 'Ranged'
    ? new RangedWeapon(name, description, weight, character)
    : new MeleeWeapon(name, description, weight, character);
}

export function CreateWeaponFromItem(item: Item, character: ICharacter): MeleeWeapon | RangedWeapon {
  const displayName = item.material && !item.name.includes(item.material) ? `${item.material} ${item.name}` : item.name;
  const weapon = CreateWeapon(displayName, item.description, item.weight, character);
  weapon.isPreferred = Boolean(item.isPreferred);
  weapon.isPreferredOffHand = Boolean(item.isPreferredOffHand);
  return weapon;
}

export class ItemWeapon extends MeleeWeapon {
  constructor(item: Item, character: ICharacter) {
    const displayName = item.material && !item.name.includes(item.material) ? `${item.material} ${item.name}` : item.name;
    super(displayName, item.description, item.weight, character);
    this.isPreferred = Boolean(item.isPreferred);
    this.isPreferredOffHand = Boolean(item.isPreferredOffHand);
  }
}

export class UnarmedWeapon extends MeleeWeapon {
  constructor(name: string, character: ICharacter) {
    super(name, '', 0, character);
  }

  calculateWeaponStats(character: ICharacter): void {
    const unarmedTarget = character.hooks.getTarget(UNARMED_HOOKS) as UnarmedHookTarget | undefined;
    if (unarmedTarget) {
      unarmedTarget.resolve();
      if (unarmedTarget.resolvedBonusMonkLevels > 0) {
        this.bonusMonkLevels = unarmedTarget.resolvedBonusMonkLevels;
      }
    }

    const monkUnarmedLevel = (unarmedTarget?.resolvedMonkLevels ?? 0) + (this.bonusMonkLevels || 0);
    const hasSUS = Boolean(unarmedTarget?.hasSuperiorProgression);
    const extraDieSteps = unarmedTarget?.extraDieSteps ?? 0;

    // 1. Calculate base damage from classes
    let bestDamage = '1';
    const isMonkOrSimilar = monkUnarmedLevel > 0;

    for (const charClass of character.classes || []) {
      const classData = ClassesData.get(charClass.name);
      if (classData) {
        const damage = classData.GetUnarmedDamage(character, charClass.level);
        if (this.compareDamage(damage, bestDamage) > 0) {
          bestDamage = damage;
        }
      }
    }

    // 2. Resolve unarmed progression from booked UNARMED_HOOKS
    if (isMonkOrSimilar) {
      const baseProgression = ['1d6', '1d8', '1d10', '2d6', '2d8', '2d10', '4d8'];
      const susBonus = hasSUS ? (unarmedTarget?.superiorMonkBonusLevels ?? 4) : 0;
      const calculatedLevel = monkUnarmedLevel + susBonus;

      let baseKey = 0;
      if (calculatedLevel < 4) baseKey = 0;
      else if (calculatedLevel < 8) baseKey = 1;
      else if (calculatedLevel < 12) baseKey = 2;
      else if (calculatedLevel < 16) baseKey = 3;
      else if (calculatedLevel < 20) baseKey = 4;
      else baseKey = 5;

      baseKey += extraDieSteps;
      const finalKey = Math.min(baseKey, baseProgression.length - 1);
      this.baseDamage = baseProgression[finalKey];
    } else if (hasSUS) {
      const susProgression = ['1d4', '1d6', '1d8', '1d10', '2d6', '2d8'];
      const calculatedLevel = unarmedTarget?.superiorNonMonkHd ?? (character.HD || 1);

      let baseKey = 0;
      if (calculatedLevel < 8) baseKey = 0;
      else if (calculatedLevel < 12) baseKey = 1;
      else if (calculatedLevel < 16) baseKey = 2;
      else if (calculatedLevel < 20) baseKey = 3;
      else baseKey = 4;

      baseKey += extraDieSteps;
      const finalKey = Math.min(baseKey, susProgression.length - 1);
      this.baseDamage = susProgression[finalKey];
    } else {
      this.baseDamage = bestDamage;
      if (extraDieSteps > 0) {
        const regularProgression = ['1d2', '1d3', '1d4', '1d6', '1d8', '2d6'];
        const index = regularProgression.indexOf(this.baseDamage);
        if (index !== -1) {
          this.baseDamage = regularProgression[Math.min(index + extraDieSteps, regularProgression.length - 1)];
        }
      }
    }

    const sizeStep = (character.size.currentSize.bonus - character.size.score.bonus) / 4;
    this.damage = scaleWeaponDamage(this.baseDamage, sizeStep);
  }

  private compareDamage(dmg1: string, dmg2: string): number {
    const getAvg = (dice: string) => {
      const match = dice.match(/(\d+)d(\d+)/);
      if (!match) return parseInt(dice) || 0;
      return (parseInt(match[1]) * (parseInt(match[2]) + 1)) / 2;
    };
    return getAvg(dmg1) - getAvg(dmg2);
  }
}

export function getIncreasedDamage(damage: string): string {
  if (damage.includes('/')) {
    return damage.split('/').map(part => getIncreasedDamage(part.trim())).join('/');
  }
  switch (damage) {
    case '1d2': return '1d3';
    case '1d3': return '1d4';
    case '1d4': return '1d6';
    case '1d6': return '1d8';
    case '1d8': return '2d6';
    case '1d10': return '2d8';
    case '1d12': return '3d6';
    case '2d4': return '2d6';
    case '2d6': return '3d6';
    case '2d8': return '3d8';
    case '2d10': return '4d8';
    case '3d6': return '4d6';
    case '3d8': return '4d8';
    case '4d6': return '6d6';
    case '4d8': return '6d8';
    case '6d6': return '8d6';
    case '6d8': return '8d8';
    case '8d6': return '12d6';
    case '8d8': return '12d8';
    default: return damage;
  }
}

export function getDecreasedDamage(damage: string): string {
  if (damage.includes('/')) {
    return damage.split('/').map(part => getDecreasedDamage(part.trim())).join('/');
  }
  switch (damage) {
    case '1d2': return '1';
    case '1d3': return '1d2';
    case '1d4': return '1d3';
    case '1d6': return '1d4';
    case '1d8': return '1d6';
    case '1d10': return '1d8';
    case '1d12': return '1d10';
    case '2d4': return '1d6';
    case '2d6': return '1d8';
    case '2d8': return '1d10';
    case '2d10': return '2d8';
    case '3d6': return '2d6';
    case '3d8': return '2d8';
    case '4d8': return '2d10';
    case '4d6': return '3d6';
    case '6d6': return '4d6';
    case '6d8': return '4d8';
    case '8d6': return '6d6';
    case '8d8': return '6d8';
    case '12d6': return '8d6';
    case '12d8': return '8d8';
    default: return damage;
  }
}

export function scaleWeaponDamage(baseDamage: string, sizeStep: number): string {
  let current = baseDamage;
  if (sizeStep > 0) {
    for (let i = 0; i < sizeStep; i++) {
      current = getIncreasedDamage(current);
    }
  } else if (sizeStep < 0) {
    for (let i = 0; i < Math.abs(sizeStep); i++) {
      current = getDecreasedDamage(current);
    }
  }
  return current;
}
