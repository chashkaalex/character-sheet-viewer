import { ModifierTypes, Sizes, SizeInfo } from './constants';
import type { Ability } from './properties/abilities/ability';
import type { StaticPropertyEffect, DynamicPropertyEffect, BaseEffect, EffectData } from './state/effects';
import type { Item } from './gear/items/items';
import type { Weapon } from './gear/weapons/weapons';
import type { ICharacter } from './icharacter';
import type { HookRegistry } from './hooks/hook_registry';

export type GearItem = Item | Weapon;

export interface IPropertyRegistry {
  hooks?: HookRegistry;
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

let nextPropertyUid = 1;

export abstract class BaseProperty<T> {
  protected _initialBaseScore: T;
  protected _resolvedBaseScore: T;
  protected _resolvedCurrentScore: T;
  protected _resolvedEffects: StaticPropertyEffect[] = [];
  protected _resolvedActiveEffects: StaticPropertyEffect[] = [];
  protected _registry: HookRegistry | null = null;
  protected _baseNodeId: string;
  protected _currentNodeId: string;
  protected _localBaseDirty: boolean = true;
  protected _localCurrentDirty: boolean = true;
  public name?: string;

  constructor(baseScore: T, name?: string) {
    this._initialBaseScore = baseScore;
    this._resolvedBaseScore = baseScore;
    this._resolvedCurrentScore = baseScore;
    this.name = name;
    const uid = nextPropertyUid++;
    const label = name ? `${name}#${uid}` : `anon#${uid}`;
    this._baseNodeId = `prop:${label}:base`;
    this._currentNodeId = `prop:${label}:current`;

    if (currentRegistry) {
      this._registry = currentRegistry.hooks ?? null;
      if (this._registry) {
        this._registry.onInvalidate(() => {
          this._localBaseDirty = true;
          this._localCurrentDirty = true;
        });
      }
    }
  }

  protected finishPropertyRegistration(): void {
    if (currentRegistry && this.name) {
      currentRegistry.registerProperty(this.name, this);
    }
  }

  public attachRegistry(registry: HookRegistry): void {
    if (this._registry === registry) return;
    this._registry = registry;
    this._localBaseDirty = true;
    this._localCurrentDirty = true;
    registry.onInvalidate(() => {
      this._localBaseDirty = true;
      this._localCurrentDirty = true;
    });
  }

  protected markDirty(): void {
    this._localBaseDirty = true;
    this._localCurrentDirty = true;
    if (this._registry && this._registry.phase === 'RESOLVED') {
      this._registry.invalidateComputedState();
    }
  }

  protected ensureBaseResolved(): void {
    if (this._registry) {
      this._registry.resolveNode(this._baseNodeId, () => {
        this.computeBaseScore();
        this._localBaseDirty = false;
      });
    } else if (this._localBaseDirty) {
      this.computeBaseScore();
      this._localBaseDirty = false;
    }
  }

  protected ensureCurrentResolved(): void {
    if (this._registry) {
      this._registry.resolveNode(this._currentNodeId, () => {
        this.ensureBaseResolved();
        this.computeCurrentScore();
        this._localCurrentDirty = false;
      });
    } else if (this._localCurrentDirty) {
      this.ensureBaseResolved();
      this.computeCurrentScore();
      this._localCurrentDirty = false;
    }
  }

  protected abstract computeBaseScore(): void;
  protected abstract computeCurrentScore(): void;

  public get score(): T {
    this.ensureBaseResolved();
    return this._resolvedBaseScore;
  }

  public set score(val: T) {
    this.setBaseScore(val);
  }

  public setBaseScore(val: T): void {
    this._initialBaseScore = val;
    this.markDirty();
  }

  public get currentScore(): T {
    this.ensureCurrentResolved();
    return this._resolvedCurrentScore;
  }

  public set currentScore(val: T) {
    this._resolvedCurrentScore = val;
  }

  public get effects(): StaticPropertyEffect[] {
    this.ensureCurrentResolved();
    return this._resolvedEffects;
  }

  public set effects(val: StaticPropertyEffect[]) {
    this._resolvedEffects = val;
  }

  public get activeEffects(): StaticPropertyEffect[] {
    this.ensureCurrentResolved();
    return this._resolvedActiveEffects;
  }

  public set activeEffects(val: StaticPropertyEffect[]) {
    this._resolvedActiveEffects = val;
  }

  public abstract applyEffect(effect: StaticPropertyEffect): void;
  public abstract applyPermanentEffect(value: number): void;
}

type BookedModifiableEffect =
  | { kind: 'static'; effect: StaticPropertyEffect }
  | { kind: 'dynamic'; effect: DynamicPropertyEffect; character: ICharacter };

export class ModifiableProperty extends BaseProperty<number> {
  public isRollable: boolean;
  private _permanentDeltas: number[] = [];
  private _bookedEffects: BookedModifiableEffect[] = [];

  constructor(baseScore: number, name?: string, isRollable: boolean = false) {
    super(baseScore, name);
    this.isRollable = isRollable;
    this._permanentDeltas = [];
    this._bookedEffects = [];
    this.finishPropertyRegistration();
  }

  public override applyEffect(effect: StaticPropertyEffect): void {
    if (!this._bookedEffects) this._bookedEffects = [];
    this._bookedEffects.push({ kind: 'static', effect });
    this.markDirty();
  }

  public bookDynamicEffect(effect: DynamicPropertyEffect, character: ICharacter): void {
    if (!this._bookedEffects) this._bookedEffects = [];
    this._bookedEffects.push({ kind: 'dynamic', effect, character });
    this.markDirty();
  }

  public override applyPermanentEffect(value: number): void {
    if (!this._permanentDeltas) this._permanentDeltas = [];
    this._permanentDeltas.push(value);
    this.markDirty();
  }

  public hasBookedState(): boolean {
    return (
      this._initialBaseScore !== 0 ||
      (this._permanentDeltas && this._permanentDeltas.length > 0) ||
      (this._bookedEffects && this._bookedEffects.length > 0)
    );
  }

  protected override computeBaseScore(): void {
    let base = this._initialBaseScore;
    for (const delta of this._permanentDeltas) {
      base += delta;
    }
    this._resolvedBaseScore = base;
  }

  protected override computeCurrentScore(): void {
    let current = this._resolvedBaseScore;
    const allEffects: StaticPropertyEffect[] = [];
    const active: StaticPropertyEffect[] = [];
    const postAdditiveEntries: Array<{ effect: DynamicPropertyEffect; character: ICharacter }> = [];

    for (const entry of this._bookedEffects) {
      if (entry.kind === 'dynamic' && entry.effect.postAdditiveResolver) {
        postAdditiveEntries.push(entry);
        continue;
      }

      const staticEff =
        entry.kind === 'static'
          ? entry.effect
          : entry.effect.toStaticEffect(entry.effect.valueResolver(entry.character));

      allEffects.push(staticEff);

      const isPenalty = staticEff.value < 0;
      const isStackable = ModifierTypes[staticEff.modifierType].isStackable;
      const currentActiveEffect = active.find(
        e => e.property === staticEff.property && e.modifierType === staticEff.modifierType
      );

      if (isPenalty || isStackable || !currentActiveEffect) {
        active.push(staticEff);
        current += staticEff.value;
      } else if (
        staticEff.value > (currentActiveEffect.value || 0) ||
        (staticEff.value === (currentActiveEffect.value || 0) &&
          (staticEff.status || '').localeCompare(currentActiveEffect.status || '') < 0)
      ) {
        current += staticEff.value - currentActiveEffect.value;
        active.splice(active.indexOf(currentActiveEffect), 1);
        active.push(staticEff);
      }
    }

    for (const entry of postAdditiveEntries) {
      const delta = entry.effect.postAdditiveResolver!(current, entry.character);
      const staticEff = entry.effect.toStaticEffect(delta);
      allEffects.push(staticEff);
      active.push(staticEff);
      current += delta;
    }

    active.sort((a, b) => (a.status || '').localeCompare(b.status || '') || a.value - b.value);
    this._resolvedEffects = allEffects;
    this._resolvedActiveEffects = active;
    this._resolvedCurrentScore = current;
  }

  public get EffectsString(): string {
    if (this.activeEffects.length > 0) {
      const activeEffectsToDisplay = this.activeEffects
        .filter(e => e.value !== 0)
        .slice()
        .sort((a, b) => (a.status || '').localeCompare(b.status || '') || a.value - b.value);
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
  private _permanentSteps: number[] = [];
  private _bookedSizeEffects: StaticPropertyEffect[] = [];

  constructor(size: SizeInfo) {
    super(size, 'size');
    this._permanentSteps = [];
    this._bookedSizeEffects = [];
    this.finishPropertyRegistration();
  }

  public get currentSize(): SizeInfo {
    return this.currentScore;
  }

  public set currentSize(value: SizeInfo) {
    this._resolvedCurrentScore = value;
  }

  public get modifier(): number {
    return this.currentSize.modifier;
  }

  public get bonus(): number {
    return this.currentSize.bonus;
  }

  public override applyEffect(effect: StaticPropertyEffect): void {
    this._bookedSizeEffects.push(effect);
    this.markDirty();
  }

  public override applyPermanentEffect(value: number): void {
    this._permanentSteps.push(value);
    this.markDirty();
  }

  protected override computeBaseScore(): void {
    let base = this._initialBaseScore;
    for (const step of this._permanentSteps) {
      if (step === 0) continue;
      base = step > 0 ? Sizes[base.next] : Sizes[base.previous];
    }
    this._resolvedBaseScore = base;
  }

  protected override computeCurrentScore(): void {
    let cur = this._resolvedBaseScore;
    const all: StaticPropertyEffect[] = [];
    for (const eff of this._bookedSizeEffects) {
      if (eff.value !== 0) {
        cur = eff.value > 0 ? Sizes[cur.next] : Sizes[cur.previous];
      }
      all.push(eff);
    }
    this._resolvedEffects = all;
    this._resolvedActiveEffects = [...all];
    this._resolvedCurrentScore = cur;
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
  private _allowedAbilities: Ability[] = [];
  public size: CreatureSize;
  public globalAtkBonus: ModifiableProperty;
  public rangeAtkBonus: ModifiableProperty;

  constructor(
    name: string,
    bab: ModifiableProperty,
    ability: Ability,
    size: CreatureSize,
    globalAtkBonus: ModifiableProperty,
    rangeAtkBonus: ModifiableProperty
  ) {
    super(0, name, true);
    this.bab = bab;
    this.ability = ability;
    this.size = size;
    this.globalAtkBonus = globalAtkBonus;
    this.rangeAtkBonus = rangeAtkBonus;
  }

  public allowAttackAbility(candidate: Ability): void {
    if (!this._allowedAbilities.includes(candidate)) {
      this._allowedAbilities.push(candidate);
      this.markDirty();
    }
  }

  public get effectiveAbility(): Ability {
    let best = this.ability;
    for (const cand of this._allowedAbilities) {
      if (cand.modifier > best.modifier) {
        best = cand;
      }
    }
    return best;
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

  public override bookDynamicEffect(effect: DynamicPropertyEffect, character: ICharacter): void {
    super.bookDynamicEffect(effect, character);
    const cloneDynamic = (targetName?: string): DynamicPropertyEffect =>
      Object.assign(Object.create(Object.getPrototypeOf(effect)), effect, {
        property: targetName || effect.property
      });
    this.offense.bookDynamicEffect(cloneDynamic(this.offense.name), character);
    this.defense.bookDynamicEffect(cloneDynamic(this.defense.name), character);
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
    if (
      !this.list.some(
        existing => existing.status === effect.status && existing.description === effect.description
      )
    ) {
      this.list.push(effect);
    }
  }

  public get state(): any {
    return {
      list: this.list
    };
  }
}
