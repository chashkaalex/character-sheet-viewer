import { ICharacter } from './icharacter';
import { AbilityNames } from './properties/abilities/ability_types';
import { CharacterClass } from './properties/race_and_classes';
import { ActionCategory, ActionCategoryDefinition, ActionCostType, ActionsData, getActionDailyPoolState, getRegisteredActionCategories, NumberAction } from './actions/actions_effects';
import { calculateTwf, TwfData } from './gear/weapons/twf';
import { calculateNormalFullAttack, calculateTwfFullAttack } from './gear/weapons/full_attack';
import { BuildWeaponDamageVariants } from './gear/weapons/weapon_extra_damage';
import { sanitizeDbLink } from './parser_utils';
import type { ManeuverEntry, ManeuverLimits } from './maneuvers';
import { GetScriptProperty } from '../services/gdoc_utilities';
import { APP_VERSION } from './version';
import { EncumbranceState } from './properties/encumbrance';
import type { CharacterAdvancementState } from './properties/advancement';
import { GetEffects, StatusesEffects } from './general_effects';
import { Armor } from './gear/items/items';
import type { QuickActionEntry } from './character_preferences';
import { isCharacterUnarmedCombatant } from './state/state';

/**
 * Character representation for the client.
 */
export interface CharacterRep {
  appVersion?: string;
  docId: string;
  hasPendingSync?: boolean;
  pinnedSpecialAttack?: string | null;
  skillFilter?: 'all' | 'trained' | 'active' | null;
  spellLayout?: 'tabs' | 'list' | null;
  quickActions?: QuickActionEntry[];
  mutationMessage?: string;
  parseWarnings: string[];
  parseErrors: string[];
  parseSuccess: boolean;
  name: string;
  rolzRoomId?: string;
  race: string;
  classes: CharacterClass[];
  initBonus: any;
  damageBonus: any;
  attacksOfOpportunity: any;
  acp: any;
  hp: { current: number; max: number };
  temporaryHp?: number;
  nonlethalDamage?: number;
  dr?: any;
  sr?: any;
  ac: any;
  speed: any;
  encumbrance?: EncumbranceState | null;
  advancement?: CharacterAdvancementState | null;
  saves: Record<string, any>;
  resistances: string;
  preparedSpells: Record<string, any>;
  skills: Record<string, any>;
  abilities: Record<string, any>;
  statuses: any[];
  actions: string[];
  maneuvers?: ManeuverEntry[];
  maneuverLimits?: ManeuverLimits;
  hasCombatLifecycleHooks?: boolean;
  spellCasting?: any;
  weapons: any[];
  specialAttacks: Record<string, any>;
  meleeTouchAttack?: any;
  rangedTouchAttack?: any;
  battleGear: any[];
  possessions: any[];
  partyName: string | null;
  partyMembers: string[];
  quickStatuses: string[];
  partyNickname?: string | null;
  partiesDocId?: string | null;
  dbLink?: string | null;
  actionsMetadata?: Record<string, {
    name: string;
    statusName?: string;
    acceptsNumber: boolean;
    minNumber?: number;
    maxNumber?: number;
    label?: string;
    category?: ActionCategory;
    actionType?: ActionCostType;
    target?: string;
    modifier?: { value: number; string: string };
    maxUses?: number;
    usedCount?: number;
    usesRemaining?: number;
  }>;
  categorizedActions?: Record<string, string[]>;
  actionCategories?: ActionCategoryDefinition[];
  actionCategoryResources?: Record<string, { remaining: number; max: number; label?: string }>;
  twf?: {
    hasTWF: boolean;
    hasImprovedTWF: boolean;
    hasGreaterTWF: boolean;
    combinations: Array<{
      mainWeaponIndex: number;
      offWeaponIndex: number;
      mainAttackBonus: number;
      offAttackBonus: number;
      mainPenalty: number;
      offPenalty: number;
      offDamageBonus: number;
      mainAtkValue: string;
      offAtkValue: string;
      offDmgValue: string;
      sneakOffDmgValue?: string;
      mainAttackString: string;
      offAttackString: string;
      offDamageString: string;
      sneakOffDamageString?: string;
      rolzDmgRollMessage?: string;
      sneakRolzDmgRollMessage?: string;
    }>;
  };
  sneakAttack?: {
    dice: number;
    string: string;
  };
  isMonk?: boolean;
  blockingShieldName?: string | null;
}

/**
 * Creates a character representation object for the client.
 * @param character The character object.
 * @returns A CharacterRep object.
 */
export function getCharacterRep(character: ICharacter): CharacterRep {
  const characterObject: CharacterRep = {
    appVersion: APP_VERSION,
    docId: character.docId,
    parseWarnings: character.parseWarnings,
    parseErrors: character.parseErrors,
    parseSuccess: character.parseSuccess,
    name: character.name,
    rolzRoomId: character.rolzRoomId,
    race: character.race,
    classes: character.classes,
    initBonus: character.InitiativeBonus?.state ?? null,
    damageBonus: character.damageBonus?.state ?? null,
    attacksOfOpportunity: character.attacksOfOpportunity?.state ?? null,
    acp: character.acp?.state ?? null,
    hp: { current: character.hp.current, max: character.hp.max },
    temporaryHp: character.temporaryHp ?? 0,
    nonlethalDamage: character.nonlethalDamage ?? 0,
    dr: character.dr?.state ?? null,
    sr: character.sr?.state ?? null,
    ac: character.ac?.state ?? null,
    speed: character.speed?.state ?? null,
    encumbrance: character.encumbrance ?? null,
    advancement: character.advancement ?? null,
    saves: {},
    resistances: character.resistances,
    preparedSpells: {},
    skills: {},
    abilities: {},
    specialAttacks: {},
    weapons: [],
    statuses: [],
    actions: [],
    maneuvers: (character.maneuvers || []).map(m => ({ ...m })),
    maneuverLimits: character.maneuverLimits ? { ...character.maneuverLimits } : undefined,
    hasCombatLifecycleHooks: Boolean(
      (character.manipulationCallbacks?.OnStartCombat?.length || 0) > 0 ||
      (character.manipulationCallbacks?.OnEndCombat?.length || 0) > 0
    ),
    isMonk: isCharacterUnarmedCombatant(character),
    battleGear: [],
    possessions: [],
    partyName: character.partyName,
    partyMembers: character.partyMembers,
    quickStatuses: character.quickStatuses,
    partyNickname: character.partyNickname ?? null,
    partiesDocId: GetScriptProperty('PARTIES_DOC_ID'),
    dbLink: sanitizeDbLink(GetScriptProperty('DB_LINK'))
  };

  // Add saves
  if (character.saves) {
    for (const saveName in character.saves) {
      if (character.saves[saveName]) {
        characterObject.saves[saveName] = character.saves[saveName].state;
      }
    }
  }

  // Add abilities
  if (character.abilities) {
    AbilityNames.forEach(abilityName => {
      if (character.abilities[abilityName]) {
        characterObject.abilities[abilityName] = character.abilities[abilityName].state;
      }
    });
  }

  // Add skills
  if (character.skills) {
    characterObject.skills = Object.fromEntries(
      character.skills.map((skill: any) => [skill.name, skill.state])
    );
  }

  // Add statuses (including any resolved description for client hover tooltips)
  if (character.statuses) {
    characterObject.statuses = character.statuses.map(st => {
      const effects = GetEffects(StatusesEffects, st.name) || [];
      const descriptions = effects
        .map((e: any) => e.description)
        .filter((d: any): d is string => typeof d === 'string' && d.trim().length > 0);
      return {
        ...st,
        description: descriptions.length > 0 ? descriptions.join(' ') : undefined
      };
    });
  }

  // Add actions
  if (character.actions) {
    characterObject.actions = character.actions;
    const actionsMetadata: Record<string, any> = {};
    const categorizedActions: Record<string, string[]> = {};
    const categories = getRegisteredActionCategories();
    categories.forEach(entry => {
      categorizedActions[entry.category] = [];
    });
    character.actions.forEach(actionName => {
      const action = ActionsData[actionName];
      if (action) {
        const isNumberAction = action instanceof NumberAction;
        const cat: ActionCategory = action.category || 'general';
        const dailyPool = getActionDailyPoolState(character, actionName, action);
        const dailyMeta = dailyPool
          ? {
            maxUses: dailyPool.maxUses,
            usedCount: dailyPool.usedCount,
            usesRemaining: dailyPool.usesRemaining
          }
          : {};
        const extraMeta = action.getExtraMetadata ? action.getExtraMetadata(character) : {};
        actionsMetadata[actionName] = {
          name: actionName,
          statusName: action.statusName,
          acceptsNumber: isNumberAction,
          minNumber: isNumberAction ? (action as any).minNumber : undefined,
          maxNumber: isNumberAction ? (action as any).maxNumberResolver(character) : undefined,
          label: isNumberAction ? (action as any).label : undefined,
          category: cat,
          actionType: action.actionType || 'standard',
          target: action.target,
          modifier: action.getModifier ? (action.getModifier(character) ?? undefined) : undefined,
          ...dailyMeta,
          ...extraMeta
        };
        if (!categorizedActions[cat]) {
          categorizedActions[cat] = [];
        }
        categorizedActions[cat].push(actionName);
      } else {
        categorizedActions.general.push(actionName);
      }
    });
    characterObject.actionsMetadata = actionsMetadata;
    characterObject.categorizedActions = categorizedActions;
    characterObject.actionCategories = categories;
  }
  if (character.actionCategoryResources && Object.keys(character.actionCategoryResources).length > 0) {
    characterObject.actionCategoryResources = { ...character.actionCategoryResources };
  }

  // Add spell casting
  if (character.spellCasting) {
    characterObject.spellCasting = character.spellCasting.state;
  }

  // Add sneak attack info if character has sneak attack dice
  const sneakProp = character.GetModifiableProperty('sneakAttackDice');
  const charSneakDice = sneakProp ? sneakProp.currentScore : 0;
  const charSneakEffectsString = sneakProp ? sneakProp.EffectsString : '';
  if (charSneakDice > 0) {
    characterObject.sneakAttack = {
      dice: charSneakDice,
      string: `+${charSneakDice}d6${charSneakEffectsString ? ` (${charSneakEffectsString})` : ''}`
    };
  }

  // Add weapons
  if (character.weapons && character.weapons.length > 0) {
    // Map weapons with their original index for TWF index remapping
    const weaponsWithOrigIndex = character.weapons.map((weapon: any, origIdx: number) => {
      const normalFull = calculateNormalFullAttack(weapon, character);
      const baseDice = (weapon.damage || '1d3').split(' ')[0];
      const baseDmgBonus = weapon.damageBonus ? weapon.damageBonus.bonus : 0;
      const baseDmgTooltip = weapon.damageBonus ? weapon.damageBonus.state.string : '';
      const dmgVariants = BuildWeaponDamageVariants(
        weapon.name,
        baseDice,
        baseDmgBonus,
        baseDmgTooltip,
        weapon.additionalDamages || [],
        charSneakDice,
        charSneakEffectsString
      );

      return {
        name: weapon.name,
        rangeType: weapon.rangeType,
        requiresTwoHands: Boolean(weapon.requiresTwoHands),
        isPreferred: Boolean(weapon.isPreferred),
        isPreferredOffHand: Boolean(weapon.isPreferredOffHand),
        attackBonus: weapon.attackBonus ? weapon.attackBonus.state : null,
        damageBonus: weapon.damageBonus ? weapon.damageBonus.state : null,
        statsString: weapon.statsString,
        atkPartString: weapon.atkPartString,
        dmgPartString: weapon.dmgPartString,
        atkValue: weapon.atkValue,
        dmgValue: dmgVariants.dmgValue,
        sneakDmgValue: dmgVariants.sneakDmgValue,
        sneakDamageString: dmgVariants.sneakDamageString,
        critValue: weapon.critValue,
        rolzAtkRollMessage: `#d20${weapon.attackBonus ? (weapon.attackBonus.bonus >= 0 ? '+' : '') + weapon.attackBonus.bonus : ''} #${weapon.name} Attack`,
        rolzDmgRollMessage: dmgVariants.rolzDmgRollMessage,
        sneakRolzDmgRollMessage: dmgVariants.sneakRolzDmgRollMessage,
        additionalDamages: weapon.additionalDamages || [],
        additionalDamageFormula: weapon.additionalDamageFormula || '',
        additionalDamageWarning: weapon.additionalDamageWarning || null,
        fullAttack: {
          normal: normalFull,
          twfMain: {} as Record<number, any>,
          twfOff: {} as Record<number, any>
        },
        _origIndex: origIdx
      };
    });

    // Sort weapons alphabetically by name
    weaponsWithOrigIndex.sort((a, b) => a.name.localeCompare(b.name));

    // Build old-index → new-index mapping
    const indexRemap = new Map<number, number>();
    weaponsWithOrigIndex.forEach((w, newIdx) => {
      indexRemap.set(w._origIndex, newIdx);
    });

    // Calculate TWF data and remap indices to match sorted order
    const twfData = calculateTwf(character, character.weapons);
    const twfFull = calculateTwfFullAttack(character, character.weapons, twfData);

    if (twfData) {
      characterObject.twf = {
        hasTWF: twfData.hasTWF,
        hasImprovedTWF: twfData.hasImprovedTWF,
        hasGreaterTWF: twfData.hasGreaterTWF,
        combinations: twfData.combinations.map(c => ({
          ...c,
          mainWeaponIndex: indexRemap.get(c.mainWeaponIndex) ?? c.mainWeaponIndex,
          offWeaponIndex: indexRemap.get(c.offWeaponIndex) ?? c.offWeaponIndex
        }))
      };
    }

    // Populate TWF full attack maps with remapped indices
    weaponsWithOrigIndex.forEach(w => {
      const origIdx = w._origIndex;

      // Main: keyed by offWeaponIndex
      const mainTwf = twfFull.twfMain[origIdx];
      if (mainTwf) {
        Object.entries(mainTwf).forEach(([offOriginalIdxStr, sequence]) => {
          const offOriginalIdx = parseInt(offOriginalIdxStr);
          const offNewIdx = indexRemap.get(offOriginalIdx);
          if (offNewIdx !== undefined) {
            w.fullAttack.twfMain[offNewIdx] = sequence;
          }
        });
      }

      // Off: keyed by mainWeaponIndex
      const offTwf = twfFull.twfOff[origIdx];
      if (offTwf) {
        Object.entries(offTwf).forEach(([mainOriginalIdxStr, sequence]) => {
          const mainOriginalIdx = parseInt(mainOriginalIdxStr);
          const mainNewIdx = indexRemap.get(mainOriginalIdx);
          if (mainNewIdx !== undefined) {
            w.fullAttack.twfOff[mainNewIdx] = sequence;
          }
        });
      }
    });

    // Strip the _origIndex helper before assigning to rep
    characterObject.weapons = weaponsWithOrigIndex.map(({ _origIndex, ...rest }) => rest);
  }

  // Add special attacks
  if (character.specialAttacks) {
    for (const [attackName, attackBonus] of Object.entries(character.specialAttacks)) {
      if (attackBonus) {
        characterObject.specialAttacks[attackName] = (attackBonus as any).state;
      }
    }
  }

  // Add melee & ranged touch attacks
  if (character.meleeTouchAttack) {
    characterObject.meleeTouchAttack = character.meleeTouchAttack.state;
  }
  if (character.rangedTouchAttack) {
    characterObject.rangedTouchAttack = character.rangedTouchAttack.state;
  }

  // Add items
  if (character.battleGear) {
    characterObject.battleGear = character.battleGear.map((item: any) => item.state);
    // Identify any non-buckler shield in Battle Gear that occupies a hand and blocks two-handed weapons/bows
    const blockingShield = character.battleGear.find((item: any) => {
      const isShield = (item instanceof Armor && item.armorType === 'Shield') ||
        (Array.isArray(item.effects) && item.effects.some((e: any) => 'modifierType' in e && e.modifierType === 'Shield'));
      if (!isShield) return false;
      return !/\bbuckler\b/i.test(item.name || '');
    });
    characterObject.blockingShieldName = blockingShield ? blockingShield.name : null;
  }

  if (character.possessions) {
    characterObject.possessions = character.possessions.map((item: any) => item.state);
  }

  return characterObject;
}
