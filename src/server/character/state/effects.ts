import { ModifierType } from '../constants';
import { BaseProperty, ModifiableProperty, currentRegistry } from '../property';
import type { ICharacter } from '../icharacter';
import { SkillsAbilities } from '../properties/skills';

/**
 * Valid property names that can be targeted by effects.
 */
export type EffectPropertyName = string;

/**
 * Resolver for dynamic values that depend on character state.
 */
export type EffectValueResolver = (character: Readonly<ICharacter>) => number;

/**
 * Callback for effects that directly mutate the character object.
 * @param character The character to mutate.
 * @param args Optional runtime-injected arguments (e.g. parsed casterClassName).
 */
export type MutatingEffectCallback = (character: ICharacter, args: Record<string, unknown>) => void;

// --- Data Interfaces for Declarative Definitions ---

export interface BaseEffectData {
    status: string;
    description?: string;
}

export interface DescriptionEffectData extends BaseEffectData {
    description: string;  // required here
}

export type TouchAcCategory = 'Armor' | 'Shield';

export interface StaticPropertyEffectData extends BaseEffectData {
    property: EffectPropertyName;
    value: number;
    modifierType: ModifierType;
    touchCategory?: TouchAcCategory;
}

export interface PermanentPropertyEffectData extends BaseEffectData {
    property: EffectPropertyName;
    value: number;
}

export type PostAdditiveValueResolver = (runningTotal: number, character: Readonly<ICharacter>) => number;

export interface DynamicPropertyEffectData extends BaseEffectData {
    property: EffectPropertyName;
    valueResolver?: EffectValueResolver;
    postAdditiveResolver?: PostAdditiveValueResolver;
    modifierType: ModifierType;
    touchCategory?: TouchAcCategory;
}

export interface MutatingEffectData extends BaseEffectData {
    callback: MutatingEffectCallback;
    property?: EffectPropertyName;
    /** Runtime-injected arguments resolved at parse time (e.g. { casterClassName: 'Cleric' }) */
    args?: Record<string, unknown>;
}

/** Union type for all declarative effect definitions */
export type EffectData = StaticPropertyEffectData
    | PermanentPropertyEffectData
    | DynamicPropertyEffectData
    | MutatingEffectData
    | DescriptionEffectData;

// --- Abstract Base ---

export abstract class BaseEffect {
    public status: string;
    public description: string;

    constructor(status: string, description: string = '') {
        this.status = status;
        this.description = description;
    }

    protected registerDescription(character: ICharacter): void {
        if (this.description) {
            character.Special.applyEffect(this);
        }
    }

    public abstract ApplyEffect(character: ICharacter): void;
}

// --- Concrete Implementations ---

/**
 * Adds a description entry to the character's Special properties stash.
 * Used for feats/items that grant abilities without a numeric bonus.
 */
export class DescriptionEffect extends BaseEffect {
    constructor(data: DescriptionEffectData) {
        super(data.status, data.description);
    }

    public ApplyEffect(character: ICharacter): void {
        character.Special.applyEffect(this);
    }
}

/**
 * Applies a fixed numeric bonus to a named character property.
 */
export class StaticPropertyEffect extends BaseEffect {
    public property: EffectPropertyName;
    public value: number;
    public modifierType: ModifierType;
    public touchCategory?: TouchAcCategory;

    constructor(data: StaticPropertyEffectData) {
        super(data.status, data.description);
        this.property = data.property;
        this.value = data.value;
        this.modifierType = data.modifierType;
        this.touchCategory = data.touchCategory;
    }

    public toStaticEffect(resolvedValue: number): StaticPropertyEffect {
        return new StaticPropertyEffect({
            status: this.status,
            description: this.description,
            property: this.property,
            value: resolvedValue,
            modifierType: this.modifierType,
            touchCategory: this.touchCategory
        });
    }

    public ApplyEffect(character: ICharacter): void {
        const isSkillProperty = SkillsAbilities[this.property] !== undefined ||
            ['Perform', 'Craft', 'Knowledge'].includes(this.property);

        const hasInitMethod = typeof character.HasPropertyInitialized === 'function';
        const isParsing = currentRegistry !== null;
        const isSkillsInitialized = !isParsing || !hasInitMethod || character.HasPropertyInitialized('Skills');
        const isPropInitialized = !isParsing || !hasInitMethod || character.HasPropertyInitialized(this.property);

        if (isSkillProperty) {
            if (isSkillsInitialized) {
                let matchedAny = false;
                character.skills.forEach((skill: any) => {
                    if (skill.name === this.property ||
                        skill.name.startsWith(this.property + ' ') ||
                        skill.name.startsWith(this.property + '(')) {
                        skill.applyEffect(this);
                        matchedAny = true;
                    }
                });
                if (matchedAny) {
                    this.registerDescription(character);
                    return;
                }
                const prop = character.GetNamedProperty(this.property);
                if (prop instanceof BaseProperty) {
                    prop.applyEffect(this);
                    this.registerDescription(character);
                } else {
                    character.parseWarnings.push(`StaticPropertyEffect: Property ${this.property} not found (${this.status})`);
                }
            } else {
                character.QueuePendingEffect(this.property, this);
            }
        } else {
            if (isPropInitialized) {
                const prop = character.GetNamedProperty(this.property);
                if (prop instanceof BaseProperty) {
                    prop.applyEffect(this);
                    this.registerDescription(character);
                } else {
                    character.parseWarnings.push(`StaticPropertyEffect: Property ${this.property} not found (${this.status})`);
                }
            } else {
                character.QueuePendingEffect(this.property, this);
            }
        }
    }
}

/**
 * Permanently raises the base score of a named property.
 * Used for class/race level-table bonuses that don't participate in stacking logic.
 */
export class PermanentPropertyEffect extends BaseEffect {
    public property: EffectPropertyName;
    public value: number;

    constructor(data: PermanentPropertyEffectData) {
        super(data.status, data.description);
        this.property = data.property;
        this.value = data.value;
    }

    public ApplyEffect(character: ICharacter): void {
        const isSkillProperty = SkillsAbilities[this.property] !== undefined ||
            ['Perform', 'Craft', 'Knowledge'].includes(this.property);

        const hasInitMethod = typeof character.HasPropertyInitialized === 'function';
        const isParsing = currentRegistry !== null;
        const isSkillsInitialized = !isParsing || !hasInitMethod || character.HasPropertyInitialized('Skills');
        const isPropInitialized = !isParsing || !hasInitMethod || character.HasPropertyInitialized(this.property);

        if (isSkillProperty) {
            if (isSkillsInitialized) {
                let matchedAny = false;
                character.skills.forEach((skill: any) => {
                    if (skill.name === this.property ||
                        skill.name.startsWith(this.property + ' ') ||
                        skill.name.startsWith(this.property + '(')) {
                        skill.applyPermanentEffect(this.value);
                        matchedAny = true;
                    }
                });
                if (matchedAny) {
                    this.registerDescription(character);
                    return;
                }
                const prop = character.GetNamedProperty(this.property);
                if (prop instanceof BaseProperty) {
                    prop.applyPermanentEffect(this.value);
                    this.registerDescription(character);
                } else {
                    character.parseWarnings.push(`PermanentPropertyEffect: Property ${this.property} not found (${this.status})`);
                }
            } else {
                character.QueuePendingEffect(this.property, this);
            }
        } else {
            if (isPropInitialized) {
                const prop = character.GetNamedProperty(this.property);
                if (prop instanceof BaseProperty) {
                    prop.applyPermanentEffect(this.value);
                    this.registerDescription(character);
                } else {
                    character.parseWarnings.push(`PermanentPropertyEffect: Property ${this.property} not found (${this.status})`);
                }
            } else {
                character.QueuePendingEffect(this.property, this);
            }
        }
    }
}

/**
 * Resolves a character-dependent value at application time,
 * then applies the result as a static bonus.
 */
export class DynamicPropertyEffect extends BaseEffect {
    public property: EffectPropertyName;
    public valueResolver: EffectValueResolver;
    public postAdditiveResolver?: PostAdditiveValueResolver;
    public modifierType: ModifierType;
    public touchCategory?: TouchAcCategory;

    constructor(data: DynamicPropertyEffectData) {
        super(data.status, data.description);
        this.property = data.property;
        this.postAdditiveResolver = data.postAdditiveResolver;
        this.valueResolver = data.valueResolver ?? ((char) => {
            const prop = char.GetNamedProperty(data.property);
            const cur = prop instanceof ModifiableProperty ? prop.currentScore : 0;
            return data.postAdditiveResolver ? data.postAdditiveResolver(cur, char) : 0;
        });
        this.modifierType = data.modifierType;
        this.touchCategory = data.touchCategory;
    }

    public toStaticEffect(resolvedValue: number): StaticPropertyEffect {
        return new StaticPropertyEffect({
            status: this.status,
            description: this.description,
            property: this.property,
            value: resolvedValue,
            modifierType: this.modifierType,
            touchCategory: this.touchCategory
        });
    }

    public ApplyEffect(character: ICharacter): void {
        const isSkillProperty = SkillsAbilities[this.property] !== undefined ||
            ['Perform', 'Craft', 'Knowledge'].includes(this.property);

        const hasInitMethod = typeof character.HasPropertyInitialized === 'function';
        const isParsing = currentRegistry !== null;
        const isSkillsInitialized = !isParsing || !hasInitMethod || character.HasPropertyInitialized('Skills');
        const isPropInitialized = !isParsing || !hasInitMethod || character.HasPropertyInitialized(this.property);

        // When a HookRegistry is active in BOOKING mode, book the dynamic resolver lazily onto the ModifiableProperty
        const canBookLazily = Boolean(character.hooks && character.hooks.phase === 'BOOKING');

        if (!canBookLazily) {
            const resolvedValue = this.valueResolver(character);
            const resolvedEffect = new StaticPropertyEffect({
                status: this.status,
                description: this.description,
                property: this.property,
                value: resolvedValue,
                modifierType: this.modifierType,
                touchCategory: this.touchCategory
            });
            resolvedEffect.ApplyEffect(character);
            return;
        }

        if (isSkillProperty) {
            if (isSkillsInitialized) {
                let matchedAny = false;
                character.skills.forEach((skill: any) => {
                    if (skill.name === this.property ||
                        skill.name.startsWith(this.property + ' ') ||
                        skill.name.startsWith(this.property + '(')) {
                        if (skill instanceof ModifiableProperty) {
                            skill.bookDynamicEffect(this, character);
                            matchedAny = true;
                        }
                    }
                });
                if (matchedAny) {
                    this.registerDescription(character);
                    return;
                }
                const prop = character.GetNamedProperty(this.property);
                if (prop instanceof ModifiableProperty) {
                    prop.bookDynamicEffect(this, character);
                    this.registerDescription(character);
                } else {
                    character.parseWarnings.push(`DynamicPropertyEffect: Property ${this.property} not found (${this.status})`);
                }
            } else {
                character.QueuePendingEffect(this.property, this);
            }
        } else {
            if (isPropInitialized) {
                const prop = character.GetNamedProperty(this.property);
                if (prop instanceof ModifiableProperty) {
                    prop.bookDynamicEffect(this, character);
                    this.registerDescription(character);
                } else {
                    character.parseWarnings.push(`DynamicPropertyEffect: Property ${this.property} not found (${this.status})`);
                }
            } else {
                character.QueuePendingEffect(this.property, this);
            }
        }
    }
}

/**
 * Executes an arbitrary callback on the character.
 * Supports runtime-injected args (e.g. a parsed casterClassName) via the `args` field.
 */
export class MutatingEffect extends BaseEffect {
    public callback: MutatingEffectCallback;
    public args: Record<string, unknown>;
    public property?: EffectPropertyName;

    constructor(data: MutatingEffectData) {
        super(data.status, data.description);
        this.callback = data.callback;
        this.args = data.args ?? {};
        this.property = data.property;
    }

    public ApplyEffect(character: ICharacter): void {
        if (this.property) {
            const hasInitMethod = typeof character.HasPropertyInitialized === 'function';
            const isParsing = currentRegistry !== null;
            const isPropInitialized = !isParsing || !hasInitMethod || character.HasPropertyInitialized(this.property);

            if (!isPropInitialized) {
                character.QueuePendingEffect(this.property, this);
                return;
            }
        }
        this.callback(character, this.args);
        this.registerDescription(character);
    }
}

/**
 * Factory that converts declarative effect data or existing BaseEffect instances
 * into executable effect classes, dispatching by shape.
 */
export function EffectFactory(effect: BaseEffect | EffectData | any): BaseEffect {
    // Already a class instance — pass through
    if (effect instanceof BaseEffect) {
        return effect;
    }

    // MutatingEffect: has a callback function
    if (typeof effect.callback === 'function') {
        return new MutatingEffect(effect as MutatingEffectData);
    }

    // DynamicPropertyEffect: valueResolver / postAdditiveResolver is a function, or legacy value-as-function
    if (
        typeof effect.valueResolver === 'function' ||
        typeof effect.postAdditiveResolver === 'function' ||
        (effect.property && typeof effect.value === 'function')
    ) {
        const data: DynamicPropertyEffectData = {
            status: effect.status,
            description: effect.description,
            property: effect.property,
            valueResolver: effect.valueResolver ?? (typeof effect.value === 'function' ? effect.value : undefined),
            postAdditiveResolver: effect.postAdditiveResolver,
            modifierType: effect.modifierType ?? effect.modifier ?? 'Generic',
            touchCategory: effect.touchCategory
        };
        return new DynamicPropertyEffect(data);
    }

    // DescriptionEffect: has a description but no numeric value — covers both
    // { description } and the legacy { property: 'Special', description } shapes.
    if (
        effect.description &&
        typeof effect.value !== 'number' &&
        typeof effect.valueResolver !== 'function' &&
        typeof effect.postAdditiveResolver !== 'function' &&
        typeof effect.callback !== 'function'
    ) {
        return new DescriptionEffect(effect as DescriptionEffectData);
    }

    // StaticPropertyEffect: numeric value with a modifierType
    if (effect.property && typeof effect.value === 'number' && effect.modifierType) {
        return new StaticPropertyEffect(effect as StaticPropertyEffectData);
    }

    // PermanentPropertyEffect: numeric value without modifierType
    if (effect.property && typeof effect.value === 'number') {
        return new PermanentPropertyEffect(effect as PermanentPropertyEffectData);
    }

    throw new Error(`EffectFactory: Unknown or invalid effect format: ${JSON.stringify(effect)}`);
}
