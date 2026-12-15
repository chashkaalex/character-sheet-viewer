import { ICharacter } from '../icharacter';
import { EffectData, StaticPropertyEffect } from '../state/effects';
import { registerStatusEffects } from '../general_effects';
import { ClassesData } from '../../classes_data/classes_general_data';

export type CoreActionCategory = 'general' | 'class' | 'feat' | 'stance' | 'item';
export type ActionCategory = CoreActionCategory | (string & {});

export interface ActionCategoryDefinition {
  category: ActionCategory;
  title: string;
}

const ActionCategoriesRegistry: ActionCategoryDefinition[] = [
  { category: 'general', title: 'General Actions' },
  { category: 'class', title: 'Class Actions' },
  { category: 'feat', title: 'Feat Actions' },
  { category: 'stance', title: 'Stances' },
  { category: 'item', title: 'Item Actions' }
];

export function registerActionCategory(category: ActionCategory, title: string): void {
  if (!ActionCategoriesRegistry.some(entry => entry.category === category)) {
    ActionCategoriesRegistry.push({ category, title });
  }
}

export function getRegisteredActionCategories(): ActionCategoryDefinition[] {
  return ActionCategoriesRegistry.map(entry => ({ ...entry }));
}

export interface ActionUseHelpers {
  adapter: any;
  removeStatus: (statusName: string) => void;
  rollWithRolz?: (room: string, formula: string, characterName: string, label?: string) => { total: number; detail: string } | null;
}

export interface ActionUseResult {
  error?: string;
  statusName?: string;
  skipDefaultStatus?: boolean;
  mutationMessage?: string;
}

export type ActionOnUseHook = (
  character: ICharacter,
  docId: string,
  actionName: string,
  targets: string[] | undefined,
  helpers: ActionUseHelpers
) => ActionUseResult | void;

export type ActionCostType =
  | 'standard'
  | 'move'
  | 'full-round'
  | 'swift'
  | 'immediate'
  | '5-foot-step'
  | 'free'
  | 'none';

export interface ActionModifierInfo {
  value: number;
  label?: string;
  string: string;
}

export interface EligibleSacrificeSlot {
  key: string;
  casterClassName: string;
  spellLevel: string;
  slotIndex: number;
  spellName: string;
  label: string;
}

export interface ActionData {
  statusName: string;
  calculateDuration: (character: ICharacter) => number;
  category: ActionCategory;
  actionType?: ActionCostType;
  effects?: EffectData[];
  healFormula?: string;
  target?: string;
  onUse?: ActionOnUseHook;
  getModifier?: (character: ICharacter) => ActionModifierInfo | null;
  getExtraMetadata?: (character: ICharacter) => Record<string, any>;
  maxDailyUsesResolver?: (character: ICharacter) => number;
}

export class NumberAction implements ActionData {
  public acceptsNumber = true;
  constructor(
    public statusName: string,
    public calculateDuration: (character: ICharacter) => number,
    public maxNumberResolver: (character: ICharacter) => number,
    public minNumber: number = 1,
    public label: string = 'Value:',
    public category: ActionCategory = 'general',
    public effects?: EffectData[],
    public actionType: ActionCostType = 'free'
  ) { }
}

export const STANDARD_COMBAT_ACTIONS: readonly string[] = [
  'Move',
  '5-Foot Step',
  'Fighting Defensively',
  'Total Defense',
  'Charge',
  'Run',
  'Withdraw',
  'Casting Defensively',
  'Aid Another',
  'Ready Action',
  'Delay'
];

export const ActionsData: Record<string, ActionData> = {
  'Cast Expeditious Retreat': {
    statusName: 'Expeditious Retreat',
    category: 'item',
    actionType: 'standard',
    calculateDuration: (_character) => 10,
    effects: [
      { status: 'Expeditious Retreat', property: 'speed', modifierType: 'Enhancement', value: 30 }
    ]
  },
  'Absolute Steel Stance': {
    statusName: 'Absolute Steel Stance',
    category: 'stance',
    actionType: 'swift',
    calculateDuration: (_character) => -1,
    effects: [
      { status: 'Absolute Steel Stance', property: 'speed', modifierType: 'Enhancement', value: 10 },
      {
        status: 'Absolute Steel Stance',
        property: 'ac',
        modifierType: 'Dodge',
        valueResolver: (character: Readonly<ICharacter>) => {
          const hasMovedEnough = character.statuses.some(s => {
            if (s.name.startsWith('Moved ')) {
              const match = s.name.match(/Moved (\d+) feet/);
              if (match) {
                const feet = parseInt(match[1], 10);
                return feet >= 10;
              }
            }
            return false;
          });
          return hasMovedEnough ? 2 : 0;
        }
      }
    ]
  },
  'Move': new NumberAction(
    'Moved',
    (_character) => 1,
    (character) => character.speed.currentScore,
    1,
    'Distance (feet):',
    'general',
    undefined,
    'move'
  ),
  'Combat Expertise': new NumberAction(
    'Combat Expertise',
    (_character) => 1,
    (character) => Math.min(5, character.bab.currentScore),
    1,
    'Penalty value:',
    'feat'
  ),
  'Power Attack': new NumberAction(
    'Power Attack',
    (_character) => 1,
    (character) => character.bab.currentScore,
    1,
    'Attack penalty:',
    'feat'
  ),
  'Stunning Fist': {
    statusName: 'Stunning Fist',
    category: 'feat',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    maxDailyUsesResolver: (character: ICharacter) => {
      const monkLevels = character.GetClassLevel('Monk') + character.GetClassLevel('Sacred Fist');
      const otherLevels = Math.max(0, (character.HD || 0) - monkLevels);
      const hasMonksBelt = (character.battleGear || []).some(
        i => i.name === 'Monks Chain Belt' && i.isEquipped !== false
      );
      return Math.max(1, monkLevels + Math.floor(otherLevels / 4) + (hasMonksBelt ? 1 : 0));
    },
    getModifier: (character: ICharacter) => {
      if (!character.HasPropertyInitialized('Stunning Fist')) return null;
      const prop = character.GetNamedProperty('Stunning Fist');
      if (!prop) return null;
      const val = typeof prop.bonus === 'number' ? prop.bonus : prop.currentScore;
      return {
        value: val,
        label: `DC ${val}`,
        string: prop.string
      };
    }
  },
  'Defensive Stance': {
    statusName: 'Defensive Stance',
    category: 'class',
    actionType: 'free',
    maxDailyUsesResolver: (character: ICharacter) =>
      Math.max(1, Math.ceil((character.GetClassLevel('Dwarven Defender') || 1) / 2)),
    calculateDuration: (character) => {
      const conAbility = character.abilities.Con;
      return conAbility ? (3 + conAbility.modifier) : 10;
    },
    effects: [
      { status: 'Defensive Stance', property: 'ac', modifierType: 'Dodge', value: 2 },
      { status: 'Defensive Stance', property: 'Str', modifierType: 'Morale', value: 4 },
      { status: 'Defensive Stance', property: 'Con', modifierType: 'Morale', value: 4 },
      { status: 'Defensive Stance', property: 'Fort', modifierType: 'Resistance', value: 2 },
      { status: 'Defensive Stance', property: 'Ref', modifierType: 'Resistance', value: 2 },
      { status: 'Defensive Stance', property: 'Will', modifierType: 'Resistance', value: 2 }
    ]
  },
  'Turn Undead': {
    statusName: 'Turn Undead',
    category: 'class',
    actionType: 'standard',
    calculateDuration: (_character) => 1,
    maxDailyUsesResolver: (character: ICharacter) => {
      const chaMod = character.abilities?.Cha?.modifier || 0;
      const extraTurningCount = (character.feats || []).filter(f => f.some(e => e.status === 'Extra Turning')).length;
      return Math.max(1, 3 + chaMod + extraTurningCount * 4);
    }
  },
  'Feat of Strength': {
    statusName: 'Feat of Strength',
    category: 'class',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    maxDailyUsesResolver: (_character) => 1,
    effects: [
      {
        status: 'Feat of Strength',
        property: 'Str',
        modifierType: 'Enhancement',
        valueResolver: (character: ICharacter) => {
          const clericLevel = character.GetClassLevel('Cleric');
          const sfLevel = character.GetClassLevel('Sacred Fist');
          return clericLevel + Math.floor(sfLevel / 2);
        }
      }
    ]
  },
  'Protective Ward': {
    statusName: 'Protective Ward',
    category: 'class',
    actionType: 'standard',
    target: 'OneCreature',
    calculateDuration: (_character) => 1,
    maxDailyUsesResolver: (_character) => 1,
    effects: [
      {
        status: 'Protective Ward',
        property: 'Fort',
        modifierType: 'Resistance',
        valueResolver: (character: ICharacter) => {
          const clericLevel = character.GetClassLevel('Cleric');
          const sfLevel = character.GetClassLevel('Sacred Fist');
          return clericLevel + Math.floor(sfLevel / 2);
        }
      },
      {
        status: 'Protective Ward',
        property: 'Ref',
        modifierType: 'Resistance',
        valueResolver: (character: ICharacter) => {
          const clericLevel = character.GetClassLevel('Cleric');
          const sfLevel = character.GetClassLevel('Sacred Fist');
          return clericLevel + Math.floor(sfLevel / 2);
        }
      },
      {
        status: 'Protective Ward',
        property: 'Will',
        modifierType: 'Resistance',
        valueResolver: (character: ICharacter) => {
          const clericLevel = character.GetClassLevel('Cleric');
          const sfLevel = character.GetClassLevel('Sacred Fist');
          return clericLevel + Math.floor(sfLevel / 2);
        }
      }
    ]
  },
  'Use Thror\'s Holy Symbol': {
    statusName: 'Use Thror\'s Holy Symbol',
    category: 'item',
    actionType: 'standard',
    calculateDuration: (_character) => 10,
    maxDailyUsesResolver: (_character) => 1,
    effects: [
      {
        status: 'Use Thror\'s Holy Symbol',
        property: 'Weapons',
        callback: (character: ICharacter, _args: Record<string, unknown>) => {
          const unarmed = character.weapons.find(w => w.name === 'Unarmed');
          if (unarmed) {
            unarmed.enhancement = 2;
            unarmed.critical = '19-20/x2';
          }
        }
      }
    ]
  },
  'Sacred Flames': {
    statusName: 'Sacred Flames',
    category: 'class',
    actionType: 'standard',
    calculateDuration: (_character) => 10,
    effects: [
      {
        status: 'Sacred Flames',
        property: 'Weapons',
        callback: (character: ICharacter, _args: Record<string, unknown>) => {
          const unarmed = character.weapons.find(w => w.name === 'Unarmed');
          if (unarmed) {
            const sfLevel = character.GetClassLevel('Sacred Fist');
            const wisMod = character.abilities.Wis?.modifier || 0;
            const extraDamage = sfLevel + Math.max(0, wisMod);
            unarmed.featDamageBonus.applyEffect(new StaticPropertyEffect({
              status: 'Sacred Flames',
              property: 'featDamageBonus',
              modifierType: 'Generic',
              value: extraDamage
            }));
          }
        }
      }
    ]
  },
  'Greater Invisibility (Whisperleaf Striders)': {
    statusName: 'Invisible',
    category: 'item',
    actionType: 'standard',
    calculateDuration: (_character) => 7,
    maxDailyUsesResolver: (_character) => 1
  },
  'Chameleon Power (Hide +10)': {
    statusName: 'Chameleon Power',
    category: 'item',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    effects: [
      { status: 'Chameleon Power', property: 'Hide', modifierType: 'Competence', value: 10 }
    ]
  },
  'Cure Critical Wounds (Helm of Glorious Recovery)': {
    statusName: 'Helm of Glorious Recovery (Used)',
    category: 'item',
    actionType: 'swift',
    calculateDuration: (_character) => -1,
    maxDailyUsesResolver: (_character) => 1,
    healFormula: '4d8+7'
  },
  'Cure Serious Wounds (Hair Shirt of Suffering)': {
    statusName: 'Hair Shirt of Suffering (Used)',
    category: 'item',
    actionType: 'standard',
    calculateDuration: (_character) => -1,
    maxDailyUsesResolver: (_character) => 1,
    healFormula: '3d8+9'
  },
  'Fireball (Goggles of the Golden Sun)': {
    statusName: 'Goggles of the Golden Sun (Used 3/3)',
    category: 'item',
    actionType: 'standard',
    calculateDuration: (_character) => -1,
    getModifier: (character: ICharacter) => {
      let highestCl = 0;
      character.spellCasting?.classSpellCastingData?.forEach(c => {
        if (c.level.currentScore > highestCl) highestCl = c.level.currentScore;
      });
      const effectiveCl = Math.max(5, highestCl);
      const dice = Math.min(10, effectiveCl);
      return {
        value: 14,
        label: `${dice}d6 (DC 14)`,
        string: `${dice}d6 fire damage (Caster Level ${effectiveCl}, Reflex DC 14 half)`
      };
    },
    getExtraMetadata: (character: ICharacter) => {
      return getGogglesFireballMetadata(character);
    },
    onUse: (character, docId, actionName, rawTargets, helpers) => {
      const meta = getGogglesFireballMetadata(character);
      if (meta.usesRemaining <= 0) {
        return { error: 'No daily uses remaining for Goggles of the Golden Sun (3/3 used)' };
      }
      if (meta.eligibleSacrificeSlots.length === 0) {
        return { error: 'Requires an unused prepared spell or spell slot of 3rd level or higher' };
      }
      const chosenKey = rawTargets && rawTargets.length > 0 ? rawTargets[0] : meta.eligibleSacrificeSlots[0].key;
      const chosenSlot = meta.eligibleSacrificeSlots.find(s => s.key === chosenKey);
      if (!chosenSlot) {
        return { error: 'Selected spell slot is not an eligible 3rd-level or higher slot' };
      }

      if (!character.rolzRoomId || character.rolzRoomId.trim() === '') {
        return { error: 'Fireball action requires a Rolz Room ID to be configured in your character sheet.' };
      }

      let highestCl = 0;
      character.spellCasting?.classSpellCastingData?.forEach(c => {
        if (c.level.currentScore > highestCl) highestCl = c.level.currentScore;
      });
      const effectiveCl = Math.max(5, highestCl);
      const dice = Math.min(10, effectiveCl);
      const damageFormula = `${dice}d6`;

      let roll: { total: number; detail: string } | null = null;
      if (helpers.rollWithRolz) {
        roll = helpers.rollWithRolz(character.rolzRoomId, damageFormula, character.name, actionName);
        if (!roll) {
          return { error: 'Rolz API is unavailable. Fireball action could not be completed.' };
        }
      }

      const classData = ClassesData.get(chosenSlot.casterClassName);
      const consumeFn = classData?.spellCastingData?.ConsumeSpellSlot;
      if (!consumeFn) {
        return { error: `Cannot consume spell slot for ${chosenSlot.casterClassName}` };
      }
      const consumeRes = consumeFn(
        docId,
        {
          casterClassName: chosenSlot.casterClassName,
          spellLevel: chosenSlot.spellLevel,
          slotIndex: chosenSlot.slotIndex,
          spellName: chosenSlot.spellName,
          isUsed: false,
          isEmpty: false
        },
        helpers.adapter
      );
      if (!consumeRes || !consumeRes.success) {
        return { error: consumeRes?.error || 'Failed to sacrifice spell slot' };
      }

      if (meta.activeStatusName) {
        helpers.removeStatus(meta.activeStatusName);
      }
      const nextUsed = meta.usedCount + 1;
      return {
        statusName: `Goggles of the Golden Sun (Used ${nextUsed}/3)`,
        mutationMessage: roll
          ? `Activated ${actionName} (sacrificed ${chosenSlot.label}). Rolled ${roll.total} fire damage (${roll.detail}, Reflex DC 14 half).`
          : undefined
      };
    }
  },
  'Furious Counterstrike': new NumberAction(
    'Furious Counterstrike',
    (_character) => 1,
    (character) => {
      const level = character.GetClassLevel('Crusader');
      return level > 0 ? (Math.floor(level / 4) + 1) * 5 : 5;
    },
    1,
    'Delayed damage pool:',
    'class'
  ),
  'Smite': {
    statusName: 'Smite',
    category: 'class',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    maxDailyUsesResolver: (character: ICharacter) => (character.GetClassLevel('Crusader') >= 18 ? 2 : 1),
    effects: [
      {
        status: 'Smite',
        property: 'meleeAttackBonus',
        modifierType: 'Generic',
        valueResolver: (character: ICharacter) => Math.max(0, character.abilities.Cha?.modifier || 0)
      },
      {
        status: 'Smite',
        property: 'meleeDamageBonus',
        modifierType: 'Generic',
        valueResolver: (character: ICharacter) => character.GetClassLevel('Crusader')
      }
    ]
  },
  'Devoted Bulwark': {
    statusName: 'Devoted Bulwark',
    category: 'feat',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    effects: [
      { status: 'Devoted Bulwark', property: 'ac', modifierType: 'Morale', value: 1 }
    ]
  },
  'Iron Guard\'s Glare Stance': {
    statusName: 'Iron Guard\'s Glare Stance',
    category: 'stance',
    actionType: 'swift',
    calculateDuration: (_character) => -1,
    effects: [
      {
        status: 'Iron Guard\'s Glare Stance',
        description: 'Any opponent that you threaten takes a -4 penalty on attack rolls against your allies.'
      }
    ]
  },
  'Roots of the Mountain Stance': {
    statusName: 'Roots of the Mountain Stance',
    category: 'stance',
    actionType: 'swift',
    calculateDuration: (_character) => -1,
    effects: [
      { status: 'Roots of the Mountain Stance', property: 'Bull rush (Defense)', modifierType: 'Generic', value: 10 },
      { status: 'Roots of the Mountain Stance', property: 'Overrun (Defense)', modifierType: 'Generic', value: 10 },
      { status: 'Roots of the Mountain Stance', property: 'Trip (Defense)', modifierType: 'Generic', value: 10 },
      { status: 'Roots of the Mountain Stance', property: 'Tumble', modifierType: 'Generic', value: 10 },
      { status: 'Roots of the Mountain Stance', property: 'dr', modifierType: 'Generic', value: 2 },
      {
        status: 'Roots of the Mountain Stance',
        description: 'Gain DR 2/- and +10 bonus on checks against bull rush, overrun, trip, and tumble. Ends immediately if you move more than 5 feet.'
      }
    ]
  },
  'Bolstering Voice Stance': {
    statusName: 'Bolstering Voice Stance',
    category: 'stance',
    actionType: 'swift',
    calculateDuration: (_character) => -1,
    effects: [
      { status: 'Bolstering Voice Stance', property: 'Will', modifierType: 'Morale', value: 2 },
      {
        status: 'Bolstering Voice Stance',
        description: 'You and allies within 60 ft. gain a +2 morale bonus on Will saves (+4 morale bonus on saves against fear effects).'
      }
    ]
  },
  '5-Foot Step': {
    statusName: 'Moved 5 feet',
    category: 'general',
    actionType: '5-foot-step',
    calculateDuration: (_character) => 1,
    effects: [
      {
        status: 'Moved 5 feet',
        description: 'Moved 5 feet without provoking attacks of opportunity (only if no other movement is taken this round).'
      }
    ]
  },
  'Fighting Defensively': {
    statusName: 'Fighting Defensively',
    category: 'general',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    effects: [
      { status: 'Fighting Defensively', property: 'attackBonus', modifierType: 'Generic', value: -4 },
      {
        status: 'Fighting Defensively',
        property: 'ac',
        modifierType: 'Dodge',
        valueResolver: (character: Readonly<ICharacter>) =>
          (character.skills.find(s => s.name === 'Tumble')?.score ?? 0) >= 5 ? 3 : 2
      }
    ]
  },
  'Total Defense': {
    statusName: 'Total Defense',
    category: 'general',
    actionType: 'standard',
    calculateDuration: (_character) => 1,
    effects: [
      {
        status: 'Total Defense',
        property: 'ac',
        modifierType: 'Dodge',
        valueResolver: (character: Readonly<ICharacter>) =>
          (character.skills.find(s => s.name === 'Tumble')?.score ?? 0) >= 5 ? 6 : 4
      },
      {
        status: 'Total Defense',
        description: 'Cannot attack or make attacks of opportunity until your next turn.'
      }
    ]
  },
  'Charge': {
    statusName: 'Charge',
    category: 'general',
    actionType: 'full-round',
    calculateDuration: (_character) => 1,
    effects: [
      { status: 'Charge', property: 'meleeAttackBonus', modifierType: 'Generic', value: 2 },
      { status: 'Charge', property: 'ac', modifierType: 'Generic', value: -2 },
      {
        status: 'Charge',
        property: 'speed',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => character.speed.currentScore
      }
    ]
  },
  'Charge (Grey Elf Skirmisher Boots)': {
    statusName: 'Charge',
    category: 'item',
    actionType: 'standard',
    calculateDuration: (_character) => 1,
    maxDailyUsesResolver: (_character) => 2
  },
  'Run': {
    statusName: 'Run',
    category: 'general',
    actionType: 'full-round',
    calculateDuration: (_character) => 1,
    effects: [
      {
        status: 'Run',
        property: 'speed',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => {
          const isHeavyArmor = character.battleGear.some((item: any) => item?.armorType === 'Heavy');
          const multiplier = isHeavyArmor ? 3 : 4;
          return character.speed.currentScore * (multiplier - 1);
        }
      },
      {
        status: 'Run',
        callback: (character: ICharacter) => {
          if (character.ac) {
            character.ac.losesDexToAc = true;
          }
        }
      },
      {
        status: 'Run',
        description: 'Move up to 4x speed in a straight line (3x in heavy armor; +1x with Run feat). Lose Dexterity bonus to AC unless you have the Run feat.'
      }
    ]
  },
  'Withdraw': {
    statusName: 'Withdraw',
    category: 'general',
    actionType: 'full-round',
    calculateDuration: (_character) => 1,
    effects: [
      {
        status: 'Withdraw',
        property: 'speed',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => character.speed.currentScore
      },
      {
        status: 'Withdraw',
        description: 'Move up to 2x speed; the square you start in is not considered threatened by any opponent you can see.'
      }
    ]
  },
  'Casting Defensively': {
    statusName: 'Casting Defensively',
    category: 'general',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    effects: [
      {
        status: 'Casting Defensively',
        description: 'Cast a spell without provoking attacks of opportunity (Concentration check DC 15 + spell level). Grants +4 Concentration with Combat Casting feat.'
      }
    ]
  },
  'Aid Another': {
    statusName: 'Aid Another',
    category: 'general',
    actionType: 'standard',
    calculateDuration: (_character) => 1,
    effects: [
      {
        status: 'Aid Another',
        description: 'Make a melee attack roll against AC 10 to grant an adjacent ally a +2 bonus on their next attack roll or +2 bonus to AC against the opponent.'
      }
    ]
  },
  'Ready Action': {
    statusName: 'Ready Action',
    category: 'general',
    actionType: 'standard',
    calculateDuration: (_character) => 1,
    effects: [
      {
        status: 'Ready Action',
        description: 'Prepare a standard, move, or free action to trigger on a specified condition. Your initiative shifts to just before the triggering action.'
      }
    ]
  },
  'Delay': {
    statusName: 'Delay',
    category: 'general',
    actionType: 'none',
    calculateDuration: (_character) => 1,
    effects: [
      {
        status: 'Delay',
        description: 'Voluntarily take no action and act later in the initiative order. Your initiative shifts to the point when you choose to act.'
      }
    ]
  },
  'Rage': {
    statusName: 'Rage',
    category: 'class',
    actionType: 'free',
    maxDailyUsesResolver: (character: ICharacter) => {
      const barbLevel = character.GetClassLevel('Barbarian');
      return Math.max(1, 1 + Math.floor(barbLevel / 4));
    },
    calculateDuration: (character: ICharacter) => {
      const barbLevel = character.GetClassLevel('Barbarian');
      const conBonus = barbLevel >= 20 ? 8 : barbLevel >= 11 ? 6 : 4;
      const baseConScore = character.abilities.Con?.currentScore ?? 10;
      const improvedConMod = Math.floor((baseConScore + conBonus - 10) / 2);
      return Math.max(1, 3 + improvedConMod);
    },
    effects: [
      {
        status: 'Rage',
        property: 'Str',
        modifierType: 'Morale',
        valueResolver: (character: Readonly<ICharacter>) => {
          const lvl = character.GetClassLevel('Barbarian');
          return lvl >= 20 ? 8 : lvl >= 11 ? 6 : 4;
        }
      },
      {
        status: 'Rage',
        property: 'Con',
        modifierType: 'Morale',
        valueResolver: (character: Readonly<ICharacter>) => {
          const lvl = character.GetClassLevel('Barbarian');
          return lvl >= 20 ? 8 : lvl >= 11 ? 6 : 4;
        }
      },
      {
        status: 'Rage',
        property: 'Will',
        modifierType: 'Morale',
        valueResolver: (character: Readonly<ICharacter>) => {
          const lvl = character.GetClassLevel('Barbarian');
          return lvl >= 20 ? 4 : lvl >= 11 ? 3 : 2;
        }
      },
      {
        status: 'Rage',
        property: 'ac',
        modifierType: 'Generic',
        value: -2
      },
      {
        status: 'Rage',
        description: 'Temporary Constitution increase grants +2/+3/+4 HP per Hit Die while raging.',
        callback: (character: ICharacter) => {
          const lvl = character.GetClassLevel('Barbarian');
          const conBonus = lvl >= 20 ? 8 : lvl >= 11 ? 6 : 4;
          const hpGain = Math.floor(conBonus / 2) * Math.max(1, character.HD || 1);
          // Max HP is automatically increased by conModDelta * HD in Character.ParseCharacter;
          // Rage also grants those extra HP to current HP immediately (PHB p. 25).
          character.hp.current += hpGain;
        }
      }
    ]
  },
  'Smite Evil': {
    statusName: 'Smite Evil',
    category: 'class',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    maxDailyUsesResolver: (character: ICharacter) => {
      const palLevel = character.GetClassLevel('Paladin');
      return Math.max(1, 1 + Math.floor(palLevel / 5));
    },
    effects: [
      {
        status: 'Smite Evil',
        property: 'meleeAttackBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => Math.max(0, character.abilities.Cha?.modifier || 0)
      },
      {
        status: 'Smite Evil',
        property: 'meleeDamageBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => character.GetClassLevel('Paladin')
      }
    ]
  },
  'Favored Enemy': {
    statusName: 'Favored Enemy',
    category: 'class',
    actionType: 'free',
    calculateDuration: (_character) => -1,
    effects: [
      {
        status: 'Favored Enemy',
        property: 'damageBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Bluff',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Listen',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Sense Motive',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Spot',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Survival',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      }
    ]
  },
  'Wild Shape': {
    statusName: 'Wild Shape',
    category: 'class',
    actionType: 'standard',
    maxDailyUsesResolver: (character: ICharacter) => {
      const lvl = character.GetClassLevel('Druid');
      if (lvl >= 18) return 6;
      if (lvl >= 14) return 5;
      if (lvl >= 10) return 4;
      if (lvl >= 7) return 3;
      if (lvl >= 6) return 2;
      return 1;
    },
    calculateDuration: (character: ICharacter) => {
      const lvl = Math.max(1, character.GetClassLevel('Druid'));
      return lvl * 600; // 1 hour per Druid level (600 rounds/hour)
    },
    effects: [
      {
        status: 'Wild Shape',
        description: 'Transformed into an animal, plant, or elemental form (1 hour/Druid level; heals as if rested for a night on transformation).'
      }
    ]
  },
  'Point Blank Shot (< 30 ft.)': {
    statusName: 'Point Blank Shot (< 30 ft.)',
    category: 'feat',
    actionType: 'free',
    calculateDuration: (_character) => -1,
    effects: [
      { status: 'Point Blank Shot (< 30 ft.)', property: 'rangedAttackBonus', modifierType: 'Generic', value: 1 },
      { status: 'Point Blank Shot (< 30 ft.)', property: 'rangedDamageBonus', modifierType: 'Generic', value: 1 }
    ]
  },
  'Dodge (+1 AC vs Target)': {
    statusName: 'Dodge (+1 AC vs Target)',
    category: 'feat',
    actionType: 'free',
    calculateDuration: (_character) => -1,
    effects: [
      { status: 'Dodge (+1 AC vs Target)', property: 'ac', modifierType: 'Dodge', value: 1 }
    ]
  },
  'Manyshot': {
    statusName: 'Manyshot',
    category: 'feat',
    actionType: 'standard',
    calculateDuration: (_character) => 1,
    effects: [
      {
        status: 'Manyshot',
        property: 'rangedAttackBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => {
          const bab = character.bab?.currentScore || 0;
          if (bab >= 16) return -8; // 4 arrows
          if (bab >= 11) return -6; // 3 arrows
          return -4;                // 2 arrows
        }
      },
      {
        status: 'Manyshot',
        description: 'Fires 2 arrows at -4 (BAB +6), 3 arrows at -6 (BAB +11), or 4 arrows at -8 (BAB +16) on a single ranged attack roll within 30 ft.'
      }
    ]
  },
  'Chameleon Power (Disguise Self)': {
    statusName: 'Disguise Self',
    category: 'item',
    actionType: 'standard',
    calculateDuration: (_character) => 600
  }
};

function escapeRegexText(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function getActionDailyPoolState(
  character: ICharacter,
  actionName: string,
  action: ActionData
): {
  maxUses: number;
  usedCount: number;
  usesRemaining: number;
  activeCounterStatusName: string | null;
} | null {
  if (!action.maxDailyUsesResolver) return null;
  const maxUses = Math.max(1, action.maxDailyUsesResolver(character));
  let usedCount = 0;
  let activeCounterStatusName: string | null = null;

  const escapedAction = escapeRegexText(actionName);
  const counterRegex = new RegExp(`^${escapedAction}\\s+\\(Used(?:\\s+(\\d+)\\/(\\d+))?\\)$`);

  for (const st of character.statuses || []) {
    const m = st.name.match(counterRegex);
    if (m) {
      usedCount = m[1] ? parseInt(m[1], 10) : 1;
      activeCounterStatusName = st.name;
      break;
    }
    if (st.name === action.statusName && action.statusName.endsWith('(Used)')) {
      usedCount = 1;
      activeCounterStatusName = st.name;
      break;
    }
  }

  return {
    maxUses,
    usedCount,
    usesRemaining: Math.max(0, maxUses - usedCount),
    activeCounterStatusName
  };
}

export function getGogglesFireballMetadata(character: ICharacter): {
  usedCount: number;
  usesRemaining: number;
  maxUses: number;
  activeStatusName: string | null;
  eligibleSacrificeSlots: EligibleSacrificeSlot[];
} {
  const maxUses = 3;
  let usedCount = 0;
  let activeStatusName: string | null = null;
  for (const st of character.statuses || []) {
    const m = st.name.match(/^Goggles of the Golden Sun \(Used (\d+)\/3\)$/);
    if (m) {
      usedCount = Math.min(maxUses, parseInt(m[1], 10));
      activeStatusName = st.name;
      break;
    }
  }

  const eligibleSacrificeSlots: EligibleSacrificeSlot[] = [];
  character.spellCasting?.classSpellCastingData?.forEach((casterData, casterClassName) => {
    const classData = ClassesData.get(casterClassName);
    const preparation = classData?.spellCastingData?.preparation || 'Prepared';

    Object.entries(casterData.preparedSpells || {}).forEach(([levelKey, slots]) => {
      const numericLevel = parseInt(levelKey, 10);
      if (isNaN(numericLevel) || numericLevel < 3 || !Array.isArray(slots)) return;

      if (preparation === 'Spontaneous') {
        const remaining = slots.filter(s => !s.isUsed).length;
        if (remaining > 0) {
          eligibleSacrificeSlots.push({
            key: `${casterClassName}|${levelKey}|0|Spontaneous`,
            casterClassName,
            spellLevel: levelKey,
            slotIndex: 0,
            spellName: 'Spontaneous',
            label: `${casterClassName} Level ${levelKey} Slot (${remaining} remaining)`
          });
        }
      } else {
        slots.forEach((slot, idx) => {
          if (!slot.isEmpty && !slot.isUsed && slot.spellName) {
            const levelLabel = levelKey.includes('domain') ? `Level ${numericLevel} Domain` : `Level ${levelKey}`;
            eligibleSacrificeSlots.push({
              key: `${casterClassName}|${levelKey}|${idx}|${slot.spellName}`,
              casterClassName,
              spellLevel: levelKey,
              slotIndex: idx,
              spellName: slot.spellName,
              label: `${casterClassName} ${levelLabel}: ${slot.spellName} (Slot ${idx + 1})`
            });
          }
        });
      }
    });
  });

  return {
    usedCount,
    usesRemaining: Math.max(0, maxUses - usedCount),
    maxUses,
    activeStatusName,
    eligibleSacrificeSlots
  };
}

// Register effects
const actionsEffectsForRegistration: Record<string, EffectData[]> = {};
Object.keys(ActionsData).forEach(actionName => {
  if (ActionsData[actionName].effects) {
    actionsEffectsForRegistration[ActionsData[actionName].statusName] = ActionsData[actionName].effects!;
  }
});
registerStatusEffects(actionsEffectsForRegistration);

/**
 * Dynamically registers class- or feature-specific actions into ActionsData and StatusesEffects.
 */
export function registerActions(actions: Record<string, ActionData>): void {
  const newEffects: Record<string, EffectData[]> = {};
  Object.entries(actions).forEach(([actionName, actionData]) => {
    ActionsData[actionName] = actionData;
    if (actionData.effects) {
      newEffects[actionData.statusName] = actionData.effects;
    }
  });
  if (Object.keys(newEffects).length > 0) {
    registerStatusEffects(newEffects);
  }
}
