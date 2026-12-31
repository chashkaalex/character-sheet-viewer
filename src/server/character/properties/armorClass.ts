import { ModifiableProperty, CreatureSize } from '../property';
import { CharacterClass } from './race_and_classes';
import { AbilitiesMap } from './abilities/ability_types';
import { Ability } from './abilities/ability';
import { ClassesData } from '../../classes_data/classes_general_data';
import { ModifierTypes } from '../constants';
import { HookTarget, HookRegistry, HookToken } from '../hooks/hook_registry';

export interface ArmorClassBookingApi {
  bookMaxDexCap(cap: number, source?: string, condition?: () => boolean): void;
  bookBaseAcBonus(bonus: number, condition?: () => boolean): void;
  bookApplyArmorToTouch(condition?: () => boolean): void;
  bookApplyShieldToTouch(condition?: () => boolean): void;
  bookLoseDexToAc(source: string, opts?: { allowRunOverride?: boolean }): void;
  bookRetainDexWhileRunning(source: string): void;
}

class ArmorClassHookTarget implements HookTarget<ArmorClassBookingApi> {
  public readonly id = 'armorClass';
  private _registry: HookRegistry;
  private _ac: ArmorClass | null = null;
  private _caps: Array<{ cap: number; source?: string; condition?: () => boolean }> = [];
  private _baseBonuses: Array<{ bonus: number; condition?: () => boolean }> = [];
  private _armorToTouchRules: Array<() => boolean> = [];
  private _shieldToTouchRules: Array<() => boolean> = [];
  private _loseDexRules: Array<{ source: string; allowRunOverride: boolean }> = [];
  private _retainsDexWhileRunning = false;

  public readonly api: ArmorClassBookingApi = {
    bookMaxDexCap: (cap, source, condition) => {
      this._caps.push({ cap, source, condition });
    },
    bookBaseAcBonus: (bonus, condition) => {
      this._baseBonuses.push({ bonus, condition });
    },
    bookApplyArmorToTouch: (condition) => {
      this._armorToTouchRules.push(condition ?? (() => true));
    },
    bookApplyShieldToTouch: (condition) => {
      this._shieldToTouchRules.push(condition ?? (() => true));
    },
    bookLoseDexToAc: (source, opts) => {
      this._loseDexRules.push({ source, allowRunOverride: Boolean(opts?.allowRunOverride) });
    },
    bookRetainDexWhileRunning: () => {
      this._retainsDexWhileRunning = true;
    }
  };

  constructor(registry: HookRegistry) {
    this._registry = registry;
  }

  public attachArmorClass(ac: ArmorClass): void {
    this._ac = ac;
  }

  public resolve(): void {
    this._registry.resolveNode('ac:hooks', () => {
      if (!this._ac) return;
      this._ac.maxDexBonus = null;
      this._ac.maxDexSource = null;
      this._ac.conditionalBaseBonus = 0;
      for (const entry of this._caps) {
        if (!entry.condition || entry.condition()) {
          this._ac.applyMaxDexCap(entry.cap, entry.source);
        }
      }
      for (const entry of this._baseBonuses) {
        if (!entry.condition || entry.condition()) {
          this._ac.conditionalBaseBonus += entry.bonus;
        }
      }
      if (this._armorToTouchRules.some(fn => fn())) {
        this._ac.applyArmorToTouch = true;
      }
      if (this._shieldToTouchRules.some(fn => fn())) {
        this._ac.applyShieldToTouch = true;
      }
      if (this._loseDexRules.length > 0) {
        this._ac.losesDexToAc = this._loseDexRules.some(
          rule => !rule.allowRunOverride || !this._retainsDexWhileRunning
        );
      }
    });
  }
}

export const ARMOR_CLASS_HOOKS: HookToken<ArmorClassBookingApi> = {
  id: 'armorClass',
  createTarget: (registry) => new ArmorClassHookTarget(registry)
};

export class ArmorClass extends ModifiableProperty {
  public abilities: Ability[];
  public size: CreatureSize;
  public applyShieldToTouch: boolean = false;
  public applyArmorToTouch: boolean = false;
  public maxDexBonus: number | null = null;
  public maxDexSource: string | null = null;
  public conditionalBaseBonus: number = 0;
  public get losesDexToAc(): boolean {
    this.ensureAcRulesResolved();
    return this._losesDexToAc;
  }

  public set losesDexToAc(val: boolean) {
    this._losesDexToAc = val;
  }
  private _losesDexToAc: boolean = false;

  constructor(abilities: Ability[], size: CreatureSize) {
    super(10, 'ac');
    this.abilities = abilities;
    this.size = size;
    if (this._registry) {
      const target = this._registry.ensureTarget(ARMOR_CLASS_HOOKS) as ArmorClassHookTarget;
      target.attachArmorClass(this);
    }
  }

  public addAcAbility(ability: Ability): void {
    if (ability && !this.abilities.includes(ability)) {
      this.abilities.push(ability);
      this.markDirty();
    }
  }

  private ensureAcRulesResolved(): void {
    if (this._registry) {
      const target = this._registry.getTarget(ARMOR_CLASS_HOOKS);
      if (target) {
        target.resolve();
      }
    }
  }

  public applyMaxDexCap(cap: number, source?: string): void {
    if (this.maxDexBonus === null || cap < this.maxDexBonus) {
      this.maxDexBonus = cap;
      this.maxDexSource = source || null;
    }
  }

  private getEffectiveAbilityModifier(ability: Ability, isFlatFooted: boolean = false): number {
    this.ensureAcRulesResolved();
    if (ability.name === 'Dex') {
      if (isFlatFooted || this.losesDexToAc) {
        return Math.min(0, ability.modifier);
      }
      if (this.maxDexBonus !== null && ability.modifier > this.maxDexBonus) {
        return this.maxDexBonus;
      }
    }
    return ability.modifier;
  }

  private formatAbilityString(ability: Ability, isFlatFooted: boolean = false): string {
    if (ability.name === 'Dex') {
      if (isFlatFooted || this.losesDexToAc) {
        const mod = Math.min(0, ability.modifier);
        if (mod === 0 && ability.modifier === 0) return '';
        return `+ ${mod} Dex modifier (flat-footed)`;
      }
      if (this.maxDexBonus !== null && ability.modifier > this.maxDexBonus) {
        const src = this.maxDexSource ? ` (max Dex from ${this.maxDexSource})` : ' (max Dex)';
        return `+ ${this.maxDexBonus} Dex modifier${src}`;
      }
    }
    if (ability.modifier === 0) return '';
    return `+ ${ability.ModifierString}`;
  }

  public override get score(): number {
    this.ensureAcRulesResolved();
    return super.score + this.conditionalBaseBonus;
  }

  public override set score(val: number) {
    super.score = val;
  }

  public get currentArmorClass(): number {
    this.ensureAcRulesResolved();
    const activeEffectsValue = this.activeEffects
      .filter(e => !this.losesDexToAc || e.modifierType !== 'Dodge')
      .reduce((acc, e) => acc + e.value, 0);

    return this.score +
      activeEffectsValue +
      this.size.modifier +
      this.abilities.reduce((acc, ability) => acc + this.getEffectiveAbilityModifier(ability, false), 0);
  }

  public get touchArmorClass(): number {
    this.ensureAcRulesResolved();
    const activeTouchEffectsValue = this.activeEffects
      .filter(e => {
        if (this.losesDexToAc && e.modifierType === 'Dodge') return false;
        const typeInfo = ModifierTypes[e.modifierType];
        const isShield = e.modifierType === 'Shield' || e.touchCategory === 'Shield';
        const isArmor = e.modifierType === 'Armor' || e.touchCategory === 'Armor';
        return (typeInfo && typeInfo.againstTouch) || e.value < 0 || (this.applyShieldToTouch && isShield) || (this.applyArmorToTouch && isArmor);
      })
      .reduce((acc, e) => acc + e.value, 0);

    return this.score +
      this.size.modifier +
      this.abilities.reduce((acc, ability) => acc + this.getEffectiveAbilityModifier(ability, false), 0) +
      activeTouchEffectsValue;
  }

  public get flatFootedArmorClass(): number {
    const activeFlatFootedEffectsValue = this.activeEffects
      .filter(e => e.modifierType !== 'Dodge')
      .reduce((acc, e) => acc + e.value, 0);

    const abilitiesValue = this.abilities.reduce((acc, ability) => {
      return acc + this.getEffectiveAbilityModifier(ability, true);
    }, 0);

    return this.score +
      this.size.modifier +
      abilitiesValue +
      activeFlatFootedEffectsValue;
  }

  public get touchString(): string {
    this.ensureAcRulesResolved();
    const activeTouchEffects = this.activeEffects.filter(e => {
      if (this.losesDexToAc && e.modifierType === 'Dodge') return false;
      const typeInfo = ModifierTypes[e.modifierType];
      const isShield = e.modifierType === 'Shield' || e.touchCategory === 'Shield';
      const isArmor = e.modifierType === 'Armor' || e.touchCategory === 'Armor';
      return (typeInfo && typeInfo.againstTouch) || e.value < 0 || (this.applyShieldToTouch && isShield) || (this.applyArmorToTouch && isArmor);
    });
    const effectsStr = activeTouchEffects.length > 0
      ? activeTouchEffects.map(e => `${e.value >= 0 ? '+' : ''}${e.value} (${e.status})`).join(', ')
      : '';
    const effectsPart = effectsStr ? `, ${effectsStr}` : '';
    const sizePart = this.size.string ? ` ${this.size.string}` : '';
    const abilitiesStr = this.abilities.map(a => this.formatAbilityString(a, false)).filter(Boolean).join(', ');
    const abilitiesPart = abilitiesStr ? ` ${abilitiesStr}` : '';
    return `${this.touchArmorClass} (base: ${this.score})${effectsPart}${sizePart}${abilitiesPart}`;
  }

  public get flatFootedString(): string {
    const activeFlatFootedEffects = this.activeEffects.filter(e => e.modifierType !== 'Dodge');
    const effectsStr = activeFlatFootedEffects.length > 0
      ? activeFlatFootedEffects.map(e => `${e.value >= 0 ? '+' : ''}${e.value} (${e.status})`).join(', ')
      : '';
    const effectsPart = effectsStr ? `, ${effectsStr}` : '';
    const sizePart = this.size.string ? ` ${this.size.string}` : '';
    const abilitiesStr = this.abilities.map(a => this.formatAbilityString(a, true)).filter(Boolean).join(', ');
    const abilitiesPart = abilitiesStr ? ` ${abilitiesStr}` : '';

    return `${this.flatFootedArmorClass} (base: ${this.score})${effectsPart}${sizePart}${abilitiesPart}`;
  }

  public override get string(): string {
    const effectsPart = this.EffectsString ? ` ${this.EffectsString}` : '';
    const sizePart = this.size.string ? ` ${this.size.string}` : '';
    const abilitiesStr = this.abilities.map(a => this.formatAbilityString(a, false)).filter(Boolean).join(', ');
    const abilitiesPart = abilitiesStr ? ` ${abilitiesStr}` : '';
    return `${this.currentArmorClass} (base: ${this.score})${effectsPart}${sizePart}${abilitiesPart}`;
  }

  public override get state(): any {
    return {
      ...super.state,
      bonus: this.currentArmorClass,
      touch: {
        bonus: this.touchArmorClass,
        string: this.touchString
      },
      flatFooted: {
        bonus: this.flatFootedArmorClass,
        string: this.flatFootedString
      }
    };
  }
}

/**
 * Creates an ArmorClass instance based on character classes and abilities.
 * @param classes The character's classes.
 * @param abilities The character's abilities.
 * @param size The character's size.
 * @returns An ArmorClass instance.
 */
export function CreateArmorClass(
  classes: CharacterClass[],
  abilities: AbilitiesMap,
  size: CreatureSize
): ArmorClass {
  const acAbilities: Ability[] = [];

  // Default to adding Dexterity as it applies to all characters' AC
  if (abilities.Dex) {
    acAbilities.push(abilities.Dex);
  }

  classes.forEach(c => {
    const classData = ClassesData.get(c.name);
    if (classData && classData.acAbilityName) {
      const ability = abilities[classData.acAbilityName as keyof AbilitiesMap];
      if (ability && !acAbilities.includes(ability)) {
        acAbilities.push(ability);
      }
    }
  });

  return new ArmorClass(acAbilities, size);
}
