import { ModifierTypes, Sizes, SizeInfo } from './constants';
import type { Ability } from './properties/abilities/ability';
import { StaticPropertyEffect } from './state/effects';
import type { Item } from './gear/items/items';
import type { Weapon } from './gear/weapons/weapons';
import type { BaseEffect, EffectData } from './state/effects';

export type GearItem = Item | Weapon;

export interface IPropertyRegistry {
  registerProperty(name: string, property: BaseProperty<any>): void;
  registerItem(item: GearItem): void;
  addGearEffect(statusName: string, pattern: string, effect: BaseEffect | EffectData): void;
}

export let currentRegistry: IPropertyRegistry | null = null;

export function setPropertyRegistry(registry: IPropertyRegistry | null): void {
  currentRegistry = registry;
}

/** Structural type for entries in ListOfSpecialProperties. DescriptionEffect satisfies this. */
export interface SpecialPropertyEntry {
  status: string;
  description: string;
}

export abstract class BaseProperty<T> {
  public score: T;
  public currentScore: T;
  public effects: StaticPropertyEffect[];
  public activeEffects: StaticPropertyEffect[];
  public name?: string;

  constructor(baseScore: T, name?: string) {
    this.score = baseScore;
    this.currentScore = baseScore;
    this.effects = [];
    this.activeEffects = [];
    this.name = name;
    if (currentRegistry && name) {
      currentRegistry.registerProperty(name, this);
    }
  }

  public abstract applyEffect(effect: StaticPropertyEffect): void;
  public abstract applyPermanentEffect(value: number): void;
}

export class ModifiableProperty extends BaseProperty<number> {
  public isRollable: boolean;

  constructor(baseScore: number, name?: string, isRollable: boolean = false) {
    super(baseScore, name);
    this.isRollable = isRollable;
  }

  // Removal is managed by recreating the character
  public override applyEffect(effect: StaticPropertyEffect): void {
    // Add to effects list
    this.effects.push(effect);

    const isPenalty = effect.value < 0;
    const isStackable = ModifierTypes[effect.modifierType].isStackable;
    const currentActiveEffect = this.activeEffects
      .find(e => e.property === effect.property && e.modifierType === effect.modifierType);

    if (isPenalty || isStackable || !currentActiveEffect) {
      this.activeEffects.push(effect);
      this.currentScore += effect.value;
    } else if (effect.value > (currentActiveEffect.value || 0)) {
      this.currentScore += effect.value - currentActiveEffect.value;
      this.activeEffects.splice(this.activeEffects.indexOf(currentActiveEffect), 1);
      this.activeEffects.push(effect);
    }
  }

  public override applyPermanentEffect(value: number): void {
    // Just apply the value, no reason to manage the effect itself
    this.score += value;
    this.currentScore += value;
  }

  public get EffectsString(): string {
    if (this.activeEffects.length > 0) {
      const activeEffectsToDisplay = this.activeEffects.filter(e => e.value !== 0);
      if (activeEffectsToDisplay.length > 0) {
        return activeEffectsToDisplay.map(e => {
          const sign = e.value >= 0 ? '+' : '';
          return `${sign}${e.value} (${e.status})`;
        }).join(', ');
      }
    }
    return '';
  }

  public get string(): string {
    return `${this.currentScore} (base: ${this.score})  ${this.EffectsString}`;
  }

  public get state(): any {
    const sign = this.currentScore >= 0 ? '+' : '';
    const stateObj: any = {
      score: this.score,
      currentScore: this.currentScore,
      string: this.string
    };
    if (this.isRollable) {
      stateObj.rolzRollMessage = `#d20${sign}${this.currentScore}${this.name ? ' #' + this.name : ''}`;
    }
    return stateObj;
  }
}

export class CreatureSize extends BaseProperty<SizeInfo> {
  constructor(size: SizeInfo) {
    super(size, 'size');
  }

  public get currentSize(): SizeInfo {
    return this.currentScore;
  }

  public set currentSize(value: SizeInfo) {
    this.currentScore = value;
  }

  public get modifier(): number {
    return this.currentSize.modifier;
  }

  public get bonus(): number {
    return this.currentSize.bonus;
  }

  public override applyEffect(effect: StaticPropertyEffect): void {
    this.currentSize = effect.value > 0 ? Sizes[this.currentSize.next] : Sizes[this.currentSize.previous];
    this.effects.push(effect);
    this.activeEffects.push(effect);
  }

  public override applyPermanentEffect(value: number): void {
    // Shift the base size category permanently
    const nextSize = value > 0 ? Sizes[this.score.next] : Sizes[this.score.previous];
    this.score = nextSize;
    this.currentScore = nextSize;
  }

  public get string(): string {
    if (this.currentSize.modifier === 0) {
      return '';
    }
    const modifierSign = this.currentSize.modifier > 0 ? '+' : '';
    const sizeEffects = this.effects.length > 0 ? ` (${this.effects.map(e => e.status).join(', ')})` : '';
    return `${modifierSign}${this.currentSize.modifier}${sizeEffects} size modifier`;
  }

  public get bonusString(): string {
    if (this.currentSize.bonus === 0) {
      return '';
    }
    const bonusSign = this.currentSize.bonus > 0 ? '+' : '';
    const sizeEffects = this.effects.length > 0 ? ` (${this.effects.map(e => e.status).join(', ')})` : '';
    return `${bonusSign}${this.currentSize.bonus}${sizeEffects} size bonus`;
  }
}

export class WeaponAttackBonus {
  public bab: ModifiableProperty;
  public ability: Ability;
  public size: CreatureSize;
  public enhancement: number;
  public featBonus: ModifiableProperty;
  public globalAtkBonus: ModifiableProperty;
  public rangeAtkBonus: ModifiableProperty;

  constructor(
    bab: ModifiableProperty,
    ability: Ability,
    size: CreatureSize,
    enhancement: number = 0,
    featBonus: ModifiableProperty = new ModifiableProperty(0),
    globalAtkBonus: ModifiableProperty = new ModifiableProperty(0),
    rangeAtkBonus: ModifiableProperty = new ModifiableProperty(0)
  ) {
    this.bab = bab;
    this.ability = ability;
    this.size = size;
    this.enhancement = enhancement;
    this.featBonus = featBonus;
    this.globalAtkBonus = globalAtkBonus;
    this.rangeAtkBonus = rangeAtkBonus;
  }

  public get bonus(): number {
    return this.bab.currentScore +
      this.ability.modifier +
      this.size.modifier +
      this.enhancement +
      this.featBonus.currentScore +
      this.globalAtkBonus.currentScore +
      this.rangeAtkBonus.currentScore;
  }

  public get string(): string {
    const parts: string[] = [];
    if (this.bab.currentScore !== 0 || this.bab.EffectsString) parts.push(this.bab.string);
    if (this.ability.modifier !== 0) parts.push(`+ ${this.ability.ModifierString}`);
    if (this.size.string) parts.push(this.size.string);
    if (this.enhancement !== 0) parts.push(`+${this.enhancement} enhancement`);
    if (this.globalAtkBonus.EffectsString) parts.push(this.globalAtkBonus.EffectsString);
    if (this.rangeAtkBonus.EffectsString) parts.push(this.rangeAtkBonus.EffectsString);
    if (this.featBonus.EffectsString) parts.push(this.featBonus.EffectsString);
    return parts.length > 0 ? `${this.bonus}: ${parts.join(', ')}` : `${this.bonus}`;
  }

  public get state(): any {
    return {
      bonus: this.bonus,
      string: this.string
    };
  }
}

export class TouchAttackBonus extends ModifiableProperty {
  public bab: ModifiableProperty;
  public ability: Ability;
  public finesseAbility?: Ability;
  public useFinesseCheck?: () => boolean;
  public size: CreatureSize;
  public globalAtkBonus: ModifiableProperty;
  public rangeAtkBonus: ModifiableProperty;

  constructor(
    name: string,
    bab: ModifiableProperty,
    ability: Ability,
    size: CreatureSize,
    globalAtkBonus: ModifiableProperty,
    rangeAtkBonus: ModifiableProperty,
    finesseAbility?: Ability,
    useFinesseCheck?: () => boolean
  ) {
    super(0, name, true);
    this.bab = bab;
    this.ability = ability;
    this.size = size;
    this.globalAtkBonus = globalAtkBonus;
    this.rangeAtkBonus = rangeAtkBonus;
    this.finesseAbility = finesseAbility;
    this.useFinesseCheck = useFinesseCheck;
  }

  public get effectiveAbility(): Ability {
    if (
      this.finesseAbility &&
      this.useFinesseCheck &&
      this.useFinesseCheck() &&
      this.finesseAbility.modifier > this.ability.modifier
    ) {
      return this.finesseAbility;
    }
    return this.ability;
  }

  public get bonus(): number {
    return this.bab.currentScore +
      this.effectiveAbility.modifier +
      this.size.modifier +
      this.globalAtkBonus.currentScore +
      this.rangeAtkBonus.currentScore +
      this.currentScore;
  }

  public override get string(): string {
    const parts: string[] = [];
    if (this.bab.currentScore !== 0) parts.push(`${this.bab.currentScore} BAB`);
    if (this.effectiveAbility.modifier !== 0) parts.push(this.effectiveAbility.ModifierString);
    if (this.size.string) parts.push(this.size.string);
    if (this.globalAtkBonus.EffectsString) parts.push(this.globalAtkBonus.EffectsString);
    if (this.rangeAtkBonus.EffectsString) parts.push(this.rangeAtkBonus.EffectsString);
    if (this.EffectsString) parts.push(this.EffectsString);
    return parts.length > 0 ? `${this.bonus}: ${parts.join(', ')}` : `${this.bonus}`;
  }

  public override get state(): any {
    const parentState = super.state;
    const sign = this.bonus >= 0 ? '+' : '';
    return {
      ...parentState,
      bonus: this.bonus,
      rolzRollMessage: `#d20${sign}${this.bonus}${this.name ? ' #' + this.name : ''}`
    };
  }
}

export class SpecialAttackBonus extends ModifiableProperty {
  public strength: Ability;
  public secondaryAbility?: Ability;
  public size: CreatureSize;
  public bab?: ModifiableProperty;
  public attackBonus?: ModifiableProperty;

  constructor(
    strength: Ability,
    size: CreatureSize,
    name?: string,
    bab?: ModifiableProperty,
    attackBonus?: ModifiableProperty,
    secondaryAbility?: Ability
  ) {
    super(0, name, true);
    this.strength = strength;
    this.secondaryAbility = secondaryAbility;
    this.size = size;
    this.bab = bab;
    this.attackBonus = attackBonus;
  }

  public get effectiveAbility(): Ability {
    if (this.secondaryAbility && this.secondaryAbility.modifier > this.strength.modifier) {
      return this.secondaryAbility;
    }
    return this.strength;
  }

  public get bonus(): number {
    const score = this.currentScore;
    const abilityModifier = this.effectiveAbility.modifier;
    const sizeBonus = this.size.bonus;
    const babBonus = this.bab ? this.bab.currentScore : 0;
    const atkBonus = this.attackBonus ? this.attackBonus.currentScore : 0;
    return score + abilityModifier + sizeBonus + babBonus + atkBonus;
  }

  public override get string(): string {
    const parts: string[] = [];
    if (this.effectiveAbility.modifier !== 0) parts.push(this.effectiveAbility.ModifierString);
    if (this.size.bonusString) parts.push(this.size.bonusString);
    if (this.bab && this.bab.currentScore !== 0) parts.push(`${this.bab.currentScore} BAB`);
    if (this.attackBonus?.EffectsString) parts.push(this.attackBonus.EffectsString);
    if (this.EffectsString) parts.push(this.EffectsString);
    return parts.length > 0 ? `${this.bonus}: ${parts.join(', ')}` : `${this.bonus}`;
  }

  public override get state(): any {
    const parentState = super.state;
    const sign = this.bonus >= 0 ? '+' : '';
    return {
      ...parentState,
      bonus: this.bonus,
      rolzRollMessage: `#d20${sign}${this.bonus}${this.name ? ' #' + this.name : ''}`
    };
  }
}

export class SkillCheckSpecialAttackBonus extends ModifiableProperty {
  public skillProvider: () => { bonus: number; name: string; string?: string } | undefined;
  public fallbackAbility: Ability;
  public bab?: ModifiableProperty;

  constructor(
    name: string,
    skillProvider: () => { bonus: number; name: string; string?: string } | undefined,
    fallbackAbility: Ability,
    bab?: ModifiableProperty
  ) {
    super(0, name, true);
    this.skillProvider = skillProvider;
    this.fallbackAbility = fallbackAbility;
    this.bab = bab;
  }

  public get bonus(): number {
    const skill = this.skillProvider();
    const base = skill ? skill.bonus : this.fallbackAbility.modifier;
    const babBonus = this.bab ? this.bab.currentScore : 0;
    return base + babBonus + this.currentScore;
  }

  public override get string(): string {
    const skill = this.skillProvider();
    const basePart = skill
      ? `${skill.bonus >= 0 ? '+' : ''}${skill.bonus} ${skill.name}`
      : `${this.fallbackAbility.ModifierString} (untrained)`;
    const babPart = this.bab ? `, ${this.bab.currentScore} BAB` : '';
    const extra = this.EffectsString ? ` ${this.EffectsString}` : '';
    return `${this.bonus}: ${basePart}${babPart}${extra}`.trim();
  }

  public override get state(): any {
    const parentState = super.state;
    const sign = this.bonus >= 0 ? '+' : '';
    return {
      ...parentState,
      bonus: this.bonus,
      rolzRollMessage: `#d20${sign}${this.bonus}${this.name ? ' #' + this.name : ''}`
    };
  }
}

export class OpposedSpecialAttack extends ModifiableProperty {
  public readonly offense: ModifiableProperty;
  public readonly defense: ModifiableProperty;

  constructor(name: string, offense: ModifiableProperty, defense: ModifiableProperty) {
    // Register after offense/defense are assigned so pending effects flushed during
    // registerProperty() can safely forward to both children.
    super(0, undefined, true);
    this.name = name;
    this.offense = offense;
    this.defense = defense;
    if (currentRegistry && name) {
      currentRegistry.registerProperty(name, this);
    }
  }

  private cloneEffectForTarget(effect: StaticPropertyEffect, targetName?: string): StaticPropertyEffect {
    return Object.assign(Object.create(Object.getPrototypeOf(effect)), effect, {
      property: targetName || effect.property
    });
  }

  public override applyEffect(effect: StaticPropertyEffect): void {
    super.applyEffect(effect);
    this.offense.applyEffect(this.cloneEffectForTarget(effect, this.offense.name));
    this.defense.applyEffect(this.cloneEffectForTarget(effect, this.defense.name));
  }

  public override applyPermanentEffect(value: number): void {
    super.applyPermanentEffect(value);
    this.offense.applyPermanentEffect(value);
    this.defense.applyPermanentEffect(value);
  }

  public get bonus(): number {
    const off = this.offense as any;
    return typeof off.bonus === 'number' ? off.bonus : this.offense.currentScore;
  }

  public get defenseBonus(): number {
    const def = this.defense as any;
    return typeof def.bonus === 'number' ? def.bonus : this.defense.currentScore;
  }

  public override get string(): string {
    return this.offense.string;
  }

  public override get EffectsString(): string {
    return this.offense.EffectsString;
  }

  public override get state(): any {
    const offenseState = this.offense.state;
    const defenseState = this.defense.state;
    return {
      ...offenseState,
      isOpposed: true,
      offense: offenseState,
      defense: defenseState
    };
  }
}

export class WeaponDamageBonus {
  public ability: Ability | null;
  public globalDmgBonus: ModifiableProperty;
  public weaponSpecificBonus: number;
  public featBonus: ModifiableProperty;
  public rangeDmgBonus: ModifiableProperty;
  public abilityMultiplier: number;

  constructor(
    ability: Ability | null,
    globalDmgBonus: ModifiableProperty,
    weaponSpecificBonus: number = 0,
    featBonus: ModifiableProperty = new ModifiableProperty(0),
    rangeDmgBonus: ModifiableProperty = new ModifiableProperty(0),
    abilityMultiplier: number = 1
  ) {
    this.globalDmgBonus = globalDmgBonus;
    this.ability = ability;
    this.weaponSpecificBonus = weaponSpecificBonus;
    this.featBonus = featBonus;
    this.rangeDmgBonus = rangeDmgBonus;
    this.abilityMultiplier = abilityMultiplier;
  }

  private get effectiveAbilityModifier(): number {
    if (!this.ability) return 0;
    const rawMod = this.ability.modifier;
    if (rawMod > 0 && this.abilityMultiplier !== 1) {
      return Math.floor(rawMod * this.abilityMultiplier);
    }
    return rawMod;
  }

  public get bonus(): number {
    return this.effectiveAbilityModifier +
      this.globalDmgBonus.currentScore +
      this.rangeDmgBonus.currentScore +
      this.weaponSpecificBonus +
      this.featBonus.currentScore;
  }

  public get string(): string {
    let abilityString = this.ability ? this.ability.ModifierString : '';
    if (this.ability && this.ability.modifier > 0 && this.abilityMultiplier !== 1) {
      const effMod = this.effectiveAbilityModifier;
      const sign = effMod >= 0 ? '+' : '';
      abilityString = `${sign}${effMod} (${this.abilityMultiplier}x ${this.ability.name} modifier)`;
    }
    const globalDmgBonusString = this.globalDmgBonus.EffectsString;
    const rangeDmgBonusString = this.rangeDmgBonus.EffectsString ? `, ${this.rangeDmgBonus.EffectsString}` : '';
    const weaponSpecificBonusString = this.weaponSpecificBonus !== 0 ? `, +${this.weaponSpecificBonus} weapon bonus` : '';
    const featBonusString = this.featBonus.EffectsString ? `, ${this.featBonus.EffectsString}` : '';
    return `${this.bonus}: ${abilityString} ${globalDmgBonusString}${rangeDmgBonusString}${weaponSpecificBonusString}${featBonusString}`;
  }

  public get state(): any {
    return {
      bonus: this.bonus,
      string: this.string
    };
  }
}

export class ListOfSpecialProperties {
  public list: SpecialPropertyEntry[];

  constructor() {
    this.list = [];
  }

  public applyEffect(effect: SpecialPropertyEntry): void {
    this.list.push(effect);
  }

  public get state(): any {
    return {
      list: this.list
    };
  }
}
