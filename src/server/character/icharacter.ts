import { CharacterClass } from './properties/race_and_classes';
import { AbilitiesMap } from './properties/abilities/ability_types';
import { ModifiableProperty, BaseProperty, CreatureSize, ListOfSpecialProperties, GearItem } from './property';
import { ArmorClass } from './properties/armorClass';
import { Skill } from './properties/skills';
import { SpellCasting } from './spells';
import { Status } from './state/state';
import { SavesMap } from './properties/saves';
import { BodySlotsMap, Item } from './gear/items/items';
import { BaseEffect, EffectData } from './state/effects';
import { Weapon } from './gear/weapons/weapons';
import {
    UpdateHpCallback,
    OnCastSpellCallback,
    OnStartCombatCallback,
    OnRoundElapsedCallback,
    OnEndCombatCallback,
    OnRecoverManeuversCallback
} from './manipulation_types';
import { EncumbranceState } from './properties/encumbrance';
import type { CharacterAdvancementState } from './properties/advancement';
import type { ManeuverEntry, ManeuverLimits } from './maneuvers';
import type { HookRegistry } from './hooks/hook_registry';

export interface ICharacter {
    docId: string;
    hooks: HookRegistry;
    lines: string[];
    sectionLines: Record<string, string[]>;
    parseSuccess: boolean;
    parseErrors: string[];
    parseWarnings: string[];
    name: string;
    rolzRoomId?: string;
    size: CreatureSize;
    abilities: AbilitiesMap;
    bodySlots: BodySlotsMap;
    spellCasting: SpellCasting;
    race: string;
    classes: CharacterClass[];
    skills: Skill[];
    statuses: Status[];
    actions: string[];
    maneuvers?: ManeuverEntry[];
    maneuverLimits?: ManeuverLimits;
    feats: EffectData[][];
    flaws: EffectData[][];
    battleGear: Item[];
    possessions: Item[];
    bab: ModifiableProperty;
    attackBonus: ModifiableProperty;
    meleeAttackBonus: ModifiableProperty;
    rangedAttackBonus: ModifiableProperty;
    acp: ModifiableProperty;
    specialAttacks: Record<string, ModifiableProperty>;
    meleeTouchAttack: ModifiableProperty;
    rangedTouchAttack: ModifiableProperty;
    resistances: string;
    dr: ModifiableProperty;
    sr: ModifiableProperty;
    hp: { current: number; max: number };
    HD: number;
    temporaryHp: number;
    nonlethalDamage: number;
    damageBonus: ModifiableProperty;
    meleeDamageBonus: ModifiableProperty;
    rangedDamageBonus: ModifiableProperty;
    weapons: Weapon[];
    Special: ListOfSpecialProperties;
    speed: ModifiableProperty;
    partyName: string | null;
    partyMembers: string[];
    quickStatuses: string[];
    partyNickname?: string | null;
    actionCategoryResources?: Record<string, { remaining: number; max: number; label?: string }>;
    InitiativeBonus: ModifiableProperty;
    attacksOfOpportunity: ModifiableProperty;
    ac: ArmorClass;
    saves: SavesMap;
    encumbrance?: EncumbranceState;
    advancement: CharacterAdvancementState | null;
    manipulationCallbacks: {
        UpdateHp: UpdateHpCallback[];
        OnCastSpell: OnCastSpellCallback[];
        OnStartCombat: OnStartCombatCallback[];
        OnRoundElapsed: OnRoundElapsedCallback[];
        OnEndCombat: OnEndCombatCallback[];
        OnRecoverManeuvers: OnRecoverManeuversCallback[];
    };

    ParseCharacter(): void;
    GetNamedProperty(propertyName: string): any;
    registerProperty(name: string, property: BaseProperty<any>): void;
    GetModifiableProperty(propertyName: string): ModifiableProperty;
    HasPropertyInitialized(propertyName: string): boolean;
    QueuePendingEffect(propertyName: string, effect: BaseEffect): void;
    ApplyPendingEffects(propertyName: string): void;
    ResolveAllRemainingPendingEffects(): void;
    registerItem(item: GearItem): void;
    addGearEffect(statusName: string, pattern: string, effect: BaseEffect | EffectData): void;
    HasFeat(featName: string): boolean;
    HasStatus(statusName: string): boolean;
    HasClass(className: string): boolean;
    GetClassLevel(className: string): number;
    HasFlaw(flawName: string): boolean;
    InflictDamage(amount: number, energyDamage?: Record<string, number>): number;
    CureDamage(amount: number): void;
    OnRoundsElapsed(amount: number): Status[];
    LogParseError(errorMessage: string): void;
}
