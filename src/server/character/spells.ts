import { ClassesData } from '../classes_data/classes_general_data';
import { ModifiableProperty } from './property';
import { Ability } from './properties/abilities/ability';
import { registerStatusEffects } from './general_effects';
import { EffectData, EffectFactory, StaticPropertyEffect } from './state/effects';
import { ParsedLevelSpellSlots, KnownSpellEntry, SpellSlotData, CharacterSpellSlots } from './common_types';
import { ICharacter } from './icharacter';
import { SpellCastingData } from '../classes_data/class_types';
import { FULL_ATTACK_HOOKS } from './gear/weapons/full_attack';
import {
  applyBookedSpellcastingModifiers,
  CasterLevelModifierBooking,
  getBookedCasterFacets,
  getBookedCasterSubtitle,
  getBookedMetamagicFromRegistry,
  getBookedSlotPools,
  METAMAGIC_DEFINITIONS,
  MetamagicDefinition,
  SlotPoolHook,
  SPELLCASTING_HOOKS,
  SpellcastingBookingApi
} from './hooks/spellcasting_hooks';

export {
  applyBookedSpellcastingModifiers,
  METAMAGIC_DEFINITIONS,
  SPELLCASTING_HOOKS
};
export type {
  CasterLevelModifierBooking,
  MetamagicDefinition,
  SlotPoolHook,
  SpellcastingBookingApi
};

const spontaneousPoolMarkers = new Map<string, string>();
const fixedLevelPreparedPools = new Map<string, number>();

export function registerSpontaneousPoolMarker(casterClass: string, slotKey: string, marker: string): void {
  spontaneousPoolMarkers.set(`${casterClass.toLowerCase()}::${slotKey.toLowerCase()}`, marker);
}

export function resolveSpontaneousPoolMarker(casterClass: string, slotKey: string | number): string {
  const custom = spontaneousPoolMarkers.get(`${casterClass.toLowerCase()}::${String(slotKey).toLowerCase()}`);
  return custom ?? `Level ${slotKey}:`;
}

export function registerFixedLevelPreparedPool(sectionName: string, fixedLevel: number): void {
  fixedLevelPreparedPools.set(sectionName, fixedLevel);
}

export function getFixedLevelPreparedPool(sectionName: string): number | null {
  return fixedLevelPreparedPools.has(sectionName) ? fixedLevelPreparedPools.get(sectionName)! : null;
}

const ROUNDS = 1;
const ROUNDS_PER_MINUTE = 10;

export enum SpellTarget {
  Self = 'Self',
  OneCreature = 'OneCreature',
  OneAlly = 'OneAlly',
  Party = 'Party',
  MultipleCreatures = 'MultipleCreatures',
  Area = 'Area',
  Object = 'Object',
  Special = 'Special'
}

export type SpellRange = 'Personal' | 'Touch' | 'Close' | 'Medium' | 'Long' | 'Unlimited' | string;

export type SpellSchool =
  | 'Abjuration'
  | 'Conjuration'
  | 'Divination'
  | 'Enchantment'
  | 'Evocation'
  | 'Illusion'
  | 'Necromancy'
  | 'Transmutation'
  | 'Universal';

export type DurationFormula =
  | '1 round'
  | '1 round/level'
  | '1 min'
  | '2 min'
  | '1 min/level'
  | '10 min'
  | '10 min/level'
  | '1 hour'
  | '1 hour/level'
  | '24 hours'
  | 'instantaneous'
  | 'concentration'
  | 'permanent'
  | number
  | ((casterLevel: number) => number);

export interface SpellData {
  durationFormula?: DurationFormula;
  school?: SpellSchool;
  savingThrow?: string;
  sr?: boolean;
  effects?: EffectData[];
  statusName?: string;
  range: SpellRange;
  target: SpellTarget;
  /** Human-readable area/target specification (e.g. "20-ft. radius spread" or CL-scaling callback). */
  targetDescription?: string | ((casterLevel: number) => string);
  /** Optional numeric cap on selectable targets for MultipleCreatures spells (e.g. Haste: cl => cl). */
  maxTargets?: number | ((casterLevel: number) => number);
  requiresWeaponSelection?: boolean;
  healFormula?: (casterLevel: number) => string;
  isHealingSpell?: boolean;
}

export interface ParsedMetamagicSpell {
  baseSpellName: string;
  metamagicMods: string[];
  slotAdjustment: number;
  heightenBonus: number;
  nonHeightenAdjustment: number;
}

export function ParseMetamagicSpellName(spellText: string): ParsedMetamagicSpell {
  if (typeof spellText !== 'string') {
    return { baseSpellName: '', metamagicMods: [], slotAdjustment: 0, heightenBonus: 0, nonHeightenAdjustment: 0 };
  }
  let remaining = spellText.trim();
  const metamagicMods: string[] = [];
  let slotAdjustment = 0;
  let heightenBonus = 0;
  let nonHeightenAdjustment = 0;

  while (remaining.startsWith('[')) {
    const closeIdx = remaining.indexOf(']');
    if (closeIdx === -1) break;
    const rawInside = remaining.slice(1, closeIdx).trim();
    const parts = rawInside.split(',').map(p => p.trim()).filter(Boolean);
    if (parts.length === 0) break;

    let allRecognized = true;
    const parsedBatch: Array<{ canonicalTag: string; adj: number; isHeighten: boolean }> = [];

    for (const part of parts) {
      const heightenMatch = part.match(/^Heightened(?:\s*\+?(\d+))?$/i);
      if (heightenMatch) {
        const bonus = heightenMatch[1] ? Math.max(1, parseInt(heightenMatch[1], 10)) : 1;
        parsedBatch.push({
          canonicalTag: heightenMatch[1] ? `Heightened +${bonus}` : 'Heightened',
          adj: bonus,
          isHeighten: true
        });
        continue;
      }

      const key = part.toLowerCase();
      const def = METAMAGIC_DEFINITIONS[key];
      if (def) {
        parsedBatch.push({
          canonicalTag: def.tag,
          adj: def.slotAdjustment,
          isHeighten: false
        });
      } else {
        allRecognized = false;
        break;
      }
    }

    if (!allRecognized) break;

    for (const item of parsedBatch) {
      metamagicMods.push(item.canonicalTag);
      slotAdjustment += item.adj;
      if (item.isHeighten) {
        heightenBonus += item.adj;
      } else {
        nonHeightenAdjustment += item.adj;
      }
    }
    remaining = remaining.slice(closeIdx + 1).trim();
  }

  return {
    baseSpellName: remaining,
    metamagicMods,
    slotAdjustment,
    heightenBonus,
    nonHeightenAdjustment
  };
}

export function GetMetamagicSlotAdjustment(metamagicMods: string[]): {
  slotAdjustment: number;
  heightenBonus: number;
  nonHeightenAdjustment: number;
} {
  let slotAdjustment = 0;
  let heightenBonus = 0;
  let nonHeightenAdjustment = 0;
  for (const mod of metamagicMods) {
    const parsed = ParseMetamagicSpellName(`[${mod}]`);
    slotAdjustment += parsed.slotAdjustment;
    heightenBonus += parsed.heightenBonus;
    nonHeightenAdjustment += parsed.nonHeightenAdjustment;
  }
  return { slotAdjustment, heightenBonus, nonHeightenAdjustment };
}

export function GetCharacterAvailableMetamagic(character: Readonly<ICharacter> | null | undefined): MetamagicDefinition[] {
  if (!character) return [];
  return getBookedMetamagicFromRegistry(character);
}

export const CLERIC_SPONTANEOUS_CURE_SPELLS: Record<number, string> = {
  0: 'Cure Minor Wounds',
  1: 'Cure Light Wounds',
  2: 'Cure Moderate Wounds',
  3: 'Cure Serious Wounds',
  4: 'Cure Critical Wounds',
  5: 'Cure Light Wounds, Mass',
  6: 'Cure Moderate Wounds, Mass',
  7: 'Cure Serious Wounds, Mass',
  8: 'Cure Critical Wounds, Mass'
};

export const CLERIC_SPONTANEOUS_INFLICT_SPELLS: Record<number, string> = {
  0: 'Inflict Minor Wounds',
  1: 'Inflict Light Wounds',
  2: 'Inflict Moderate Wounds',
  3: 'Inflict Serious Wounds',
  4: 'Inflict Critical Wounds',
  5: 'Inflict Light Wounds, Mass',
  6: 'Inflict Moderate Wounds, Mass',
  7: 'Inflict Serious Wounds, Mass',
  8: 'Inflict Critical Wounds, Mass'
};

export const DRUID_SPONTANEOUS_SNA_SPELLS: Record<number, string> = {
  1: 'Summon Nature\'s Ally I',
  2: 'Summon Nature\'s Ally II',
  3: 'Summon Nature\'s Ally III',
  4: 'Summon Nature\'s Ally IV',
  5: 'Summon Nature\'s Ally V',
  6: 'Summon Nature\'s Ally VI',
  7: 'Summon Nature\'s Ally VII',
  8: 'Summon Nature\'s Ally VIII',
  9: 'Summon Nature\'s Ally IX'
};

export function GetSpontaneousConversionOptions(
  casterClassName: string,
  spellLevel: number,
  spellLevelName: string
): string[] {
  if (spellLevelName.toLowerCase().includes('domain')) {
    return [];
  }
  const options: string[] = [];
  if (casterClassName === 'Cleric') {
    for (let lvl = spellLevel; lvl >= 0; lvl--) {
      if (CLERIC_SPONTANEOUS_CURE_SPELLS[lvl]) options.push(CLERIC_SPONTANEOUS_CURE_SPELLS[lvl]);
      if (CLERIC_SPONTANEOUS_INFLICT_SPELLS[lvl]) options.push(CLERIC_SPONTANEOUS_INFLICT_SPELLS[lvl]);
    }
  } else if (casterClassName === 'Druid') {
    for (let lvl = spellLevel; lvl >= 1; lvl--) {
      if (DRUID_SPONTANEOUS_SNA_SPELLS[lvl]) options.push(DRUID_SPONTANEOUS_SNA_SPELLS[lvl]);
    }
  }
  return options;
}

export function IsValidSpontaneousConversion(
  casterClassName: string,
  spellLevel: number,
  spellLevelName: string,
  targetSpell: string
): boolean {
  const options = GetSpontaneousConversionOptions(casterClassName, spellLevel, spellLevelName);
  const normTarget = normalizeQuotes(targetSpell).trim().toLowerCase();
  return options.some(opt => normalizeQuotes(opt).toLowerCase() === normTarget);
}

export interface ResolvedSpellDuration {
  rounds: number;
  text: string;
}

/**
 * Single source of truth for resolving a spell's duration into both numeric rounds
 * (for combat/status tracking) and human-readable text (for UI popups),
 * automatically doubling duration when Extend Spell ([Extended]) is applied.
 */
export function ResolveSpellDuration(
  durationFormula: DurationFormula | undefined,
  casterLevel: number,
  metamagicMods: string[] = []
): ResolvedSpellDuration {
  const cl = Math.max(1, Math.floor(casterLevel || 1));
  const isExtended = metamagicMods.some(m => m.toLowerCase() === 'extended');
  const mult = isExtended ? 2 : 1;
  const extSuffix = isExtended ? ' (Extended)' : '';
  const f = durationFormula ?? '1 min/level';

  if (typeof f === 'function') {
    const rounds = f(cl) * mult;
    return {
      rounds,
      text: `${rounds} round${rounds === 1 ? '' : 's'}${extSuffix}`
    };
  }
  if (typeof f === 'number') {
    if (f < 0) {
      return { rounds: f, text: 'Permanent' };
    }
    const rounds = f * mult;
    return {
      rounds,
      text: `${rounds} round${rounds === 1 ? '' : 's'}${extSuffix}`
    };
  }
  switch (f) {
    case 'instantaneous':
      return { rounds: 1, text: 'Instantaneous' };
    case 'concentration':
      return { rounds: 1, text: 'Concentration' };
    case 'permanent':
      return { rounds: -1, text: 'Permanent' };
    case '1 round': {
      const n = 1 * mult;
      return { rounds: n * ROUNDS, text: `${n} round${n === 1 ? '' : 's'}${extSuffix}` };
    }
    case '1 round/level': {
      const n = cl * mult;
      return { rounds: n * ROUNDS, text: `${n} round${n === 1 ? '' : 's'}${extSuffix}` };
    }
    case '1 min': {
      const n = 1 * mult;
      return { rounds: n * ROUNDS_PER_MINUTE, text: `${n} min.${extSuffix}` };
    }
    case '2 min': {
      const n = 2 * mult;
      return { rounds: n * ROUNDS_PER_MINUTE, text: `${n} min.${extSuffix}` };
    }
    case '1 min/level': {
      const n = cl * mult;
      return { rounds: n * ROUNDS_PER_MINUTE, text: `${n} min.${extSuffix}` };
    }
    case '10 min': {
      const n = 10 * mult;
      return { rounds: n * ROUNDS_PER_MINUTE, text: `${n} min.${extSuffix}` };
    }
    case '10 min/level': {
      const n = 10 * cl * mult;
      return { rounds: n * ROUNDS_PER_MINUTE, text: `${n} min.${extSuffix}` };
    }
    case '1 hour': {
      const n = 1 * mult;
      return { rounds: n * 60 * ROUNDS_PER_MINUTE, text: `${n} hr.${extSuffix}` };
    }
    case '1 hour/level': {
      const n = cl * mult;
      return { rounds: n * 60 * ROUNDS_PER_MINUTE, text: `${n} hr.${extSuffix}` };
    }
    case '24 hours': {
      const n = 24 * mult;
      return { rounds: n * 60 * ROUNDS_PER_MINUTE, text: `${n} hr.${extSuffix}` };
    }
    default: {
      const n = cl * mult;
      return { rounds: n * ROUNDS_PER_MINUTE, text: `${n} min.${extSuffix}` };
    }
  }
}

export function resolveSpellDuration(
  spellData: Pick<SpellData, 'durationFormula' | 'school'>,
  spellCasterClassData: SpellCasterClassData,
  character?: Readonly<ICharacter> | null
): number {
  const baseCl = Math.max(1, spellCasterClassData?.level?.currentScore || 1);
  let schoolMod = 0;
  if (character && spellData.school) {
    const schoolPropName = `casterLevelSchool (${spellData.school})`;
    if (character.HasPropertyInitialized(schoolPropName)) {
      schoolMod = character.GetModifiableProperty(schoolPropName).currentScore;
    }
  } else if (character && !spellData.school) {
    const universalPropName = 'casterLevelSchool (Universal)';
    if (character.HasPropertyInitialized(universalPropName)) {
      schoolMod = character.GetModifiableProperty(universalPropName).currentScore;
    }
  }
  const cl = Math.max(1, baseCl + schoolMod);
  return ResolveSpellDuration(spellData.durationFormula, cl).rounds;
}

const SpellsData: Record<string, SpellData> = {
  'Guidance': {
    school: 'Divination',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    effects: [
      { status: 'Guidance', property: 'expendable_action', modifierType: 'Competence', value: 1 }
    ],
    durationFormula: '1 round'
  },
  'Resistance': {
    school: 'Abjuration',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    effects: [
      { status: 'Resistance', property: 'Fort', modifierType: 'Resistance', value: 1 },
      { status: 'Resistance', property: 'Ref', modifierType: 'Resistance', value: 1 },
      { status: 'Resistance', property: 'Will', modifierType: 'Resistance', value: 1 }
    ],
    durationFormula: '1 min'
  },
  'Virtue': {
    school: 'Transmutation',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    effects: [
      {
        status: 'Virtue',
        description: 'Subject gains 1 temporary hit point.',
        callback: (character: ICharacter) => {
          character.temporaryHp += 1;
        }
      }
    ],
    durationFormula: '1 min'
  },
  'Detect Magic': {
    school: 'Divination',
    range: '60 ft.',
    target: SpellTarget.Area,
    durationFormula: '1 min/level'
  },
  'Light': {
    school: 'Evocation',
    range: 'Touch',
    target: SpellTarget.Object,
    durationFormula: '10 min/level'
  },
  'Mending': {
    school: 'Transmutation',
    range: '10 ft.',
    target: SpellTarget.Object,
    durationFormula: '1 round'
  },
  'Resurgence': {
    school: 'Abjuration',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    durationFormula: '1 round'
  },
  'Shield of Faith': {
    school: 'Abjuration',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    effects: [
      {
        status: 'Shield of Faith',
        property: 'ac',
        modifierType: 'Deflection',
        valueResolver: (character: ICharacter) => {
          const clericData = character.spellCasting.GetSpellCasterClassData('Cleric');
          const level = clericData ? clericData.level.currentScore : 1;
          return Math.min(5, 2 + Math.floor(level / 6));
        }
      }
    ],
    durationFormula: '1 min/level'
  },
  'Doom': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Necromancy',
    savingThrow: 'Will negates',
    sr: true,
    statusName: 'Shaken',
    durationFormula: '1 min/level'
  },
  'Lesser Restoration': {
    school: 'Conjuration',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    durationFormula: '1 round'
  },
  'Invisibility Purge': {
    school: 'Evocation',
    range: 'Personal',
    target: SpellTarget.Self,
    durationFormula: '1 min/level'
  },
  'Divine Favor': {
    school: 'Evocation',
    range: 'Personal',
    target: SpellTarget.Self,
    durationFormula: '1 min'
  },
  'Divine Power': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Evocation',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level',
    effects: [
      {
        status: 'Divine Power',
        property: 'bab',
        modifierType: 'Generic',
        valueResolver: (character: ICharacter) => Math.max(0, character.HD - character.bab.score)
      },
      {
        status: 'Divine Power',
        property: 'Str',
        modifierType: 'Enhancement',
        value: 6
      },
      {
        status: 'Divine Power',
        property: 'tempHpBonus',
        modifierType: 'Generic',
        description: 'Gain 1 temporary hit point per caster level.',
        valueResolver: (character: Readonly<ICharacter>) =>
          character.spellCasting?.GetEffectiveCasterLevel?.('Cleric', 'Evocation', character) || character.HD || 1
      }
    ]
  },
  'Bless': {
    school: 'Enchantment',
    range: '50 ft.',
    target: SpellTarget.Party,
    targetDescription: '50-ft. burst centered on you (allies)',
    durationFormula: '1 min/level',
    sr: true
  },
  'Enlarge Person': {
    school: 'Transmutation',
    range: 'Close',
    target: SpellTarget.OneCreature,
    effects: [
      { status: 'Enlarge Person', property: 'size', modifierType: 'Size', value: 1 },
      { status: 'Enlarge Person', property: 'Str', modifierType: 'Size', value: 2 },
      {
        status: 'Enlarge Person',
        property: 'Dex',
        modifierType: 'Size',
        valueResolver: (character: ICharacter) => {
          const updated = character.abilities.Dex.score - 2;
          if (updated < 1) {
            return 1 - character.abilities.Dex.score;
          }
          return -2;
        }
      }
    ],
    durationFormula: '1 min/level'
  },
  'Expeditious Retreat': {
    school: 'Transmutation',
    range: 'Personal',
    target: SpellTarget.Self,
    effects: [
      {
        status: 'Expeditious Retreat',
        property: 'speed',
        modifierType: 'Enhancement',
        value: 30
      }
    ],
    durationFormula: '1 min/level'
  },
  'Feat of Strength': {
    range: 'Personal',
    target: SpellTarget.Self,
    effects: [
      {
        status: 'Feat of Strength',
        property: 'Str',
        modifierType: 'Enhancement',
        valueResolver: (character: ICharacter) =>
          character.GetModifiableProperty('effectiveClericDomainLevel').currentScore
      }
    ],
    durationFormula: '1 round'
  },
  'Eagle\'s Splendor': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    effects: [
      { status: 'Eagle\'s Splendor', property: 'Cha', modifierType: 'Enhancement', value: 4 }
    ],
    durationFormula: '1 min/level'
  },
  'Bull\'s Strength': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    effects: [
      { status: 'Bull\'s Strength', property: 'Str', modifierType: 'Enhancement', value: 4 }
    ],
    durationFormula: '1 min/level'
  },
  'Owl\'s Wisdom': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    effects: [
      { status: 'Owl\'s Wisdom', property: 'Wis', modifierType: 'Enhancement', value: 4 }
    ],
    durationFormula: '1 min/level'
  },
  'Mage Armor': {
    school: 'Conjuration',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    effects: [
      { status: 'Mage Armor', property: 'ac', modifierType: 'Armor', value: 4 }
    ],
    durationFormula: '1 hour/level'
  },
  'Shield': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Abjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 min/level',
    effects: [
      { status: 'Shield', property: 'ac', modifierType: 'Shield', value: 4 }
    ]
  },
  'Prayer': {
    school: 'Enchantment',
    range: '40 ft.',
    target: SpellTarget.Party,
    targetDescription: '40-ft. radius burst centered on you',
    durationFormula: '1 round/level',
    sr: true,
    effects: [
      {
        status: 'Prayer',
        callback: (character: ICharacter) => {
          const bonus = 1;
          const modifierType = 'Luck';
          const status = 'Prayer';

          // Attack (attackBonus), saves (Fort, Ref, Will), weapon damage (damageBonus)
          const targetProps = ['attackBonus', 'damageBonus', 'Fort', 'Ref', 'Will'];
          targetProps.forEach(propName => {
            const prop = character.GetNamedProperty(propName);
            if (prop) {
              prop.applyEffect(new StaticPropertyEffect({
                status,
                property: propName,
                value: bonus,
                modifierType
              }));
            }
          });

          // All skills (queued on 'Skills' so order of Statuses vs Skills never matters)
          EffectFactory({
            status: 'Prayer (Skills)',
            property: 'Skills',
            callback: (char: ICharacter) => {
              char.skills.forEach(skill => {
                skill.applyEffect(new StaticPropertyEffect({
                  status,
                  property: skill.name,
                  value: bonus,
                  modifierType
                }));
              });
            }
          }).ApplyEffect(character);
        }
      }
    ]
  },
  'Haste': {
    school: 'Transmutation',
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    targetDescription: (cl: number) => `Up to ${cl} creatures (no two > 30 ft. apart)`,
    maxTargets: (cl: number) => cl,
    durationFormula: '1 round/level',
    sr: true,
    effects: [
      {
        status: 'Haste',
        property: 'speed',
        modifierType: 'Generic',
        valueResolver: (character: ICharacter) => Math.min(30, character.speed.score)
      },
      { status: 'Haste', property: 'attackBonus', modifierType: 'Generic', value: 1 },
      { status: 'Haste', property: 'ac', modifierType: 'Dodge', value: 1 },
      { status: 'Haste', property: 'Ref', modifierType: 'Dodge', value: 1 },
      {
        status: 'Haste',
        callback: (character: ICharacter) => {
          character.hooks.acquire(FULL_ATTACK_HOOKS).bookExtraAttack({
            id: 'haste',
            extraAttackTooltip: 'Haste extra attack',
            twfExtraAttackTooltip: 'Haste extra attack (main hand)',
            rolzTag: 'Haste Attack',
            count: 1,
            attackPenalty: 0,
            appliesToTwf: true
          });
        }
      }
    ]
  },
  'Inspire Courage': {
    range: 'Personal',
    target: SpellTarget.Party,
    durationFormula: -1
  },
  'Fascinate': {
    range: '90 ft.',
    target: SpellTarget.MultipleCreatures,
    durationFormula: '1 round/level'
  },
  'Suggestion': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 hour/level'
  },
  'Inspire Competence': {
    range: '30 ft.',
    target: SpellTarget.OneAlly,
    durationFormula: 20
  },
  'Inspire Greatness': {
    range: '30 ft.',
    target: SpellTarget.MultipleCreatures,
    durationFormula: 5
  },
  'Inspire Heroics': {
    range: '30 ft.',
    target: SpellTarget.MultipleCreatures,
    durationFormula: 5
  },
  'Dancing Lights': {
    school: 'Evocation',
    range: 'Medium',
    target: SpellTarget.Area,
    durationFormula: '1 min'
  },
  'Ghost Sound': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Illusion',
    savingThrow: 'Will disbelief',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Message': {
    school: 'Transmutation',
    range: 'Medium',
    target: SpellTarget.MultipleCreatures,
    durationFormula: '10 min/level'
  },
  'Prestidigitation': {
    school: 'Universal',
    range: '10 ft.',
    target: SpellTarget.Area,
    durationFormula: '1 hour'
  },
  'Cure Light Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Will half (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: (cl: number) => `1d8+${Math.min(cl, 5)}`
  },
  'Grease': {
    range: 'Close',
    target: SpellTarget.Area,
    targetDescription: '10-ft. square or one object',
    school: 'Conjuration',
    savingThrow: 'Reflex negates',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Hideous Laughter': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Silent Image': {
    range: 'Long',
    target: SpellTarget.Area,
    school: 'Illusion',
    savingThrow: 'Will disbelief',
    sr: false,
    durationFormula: 'concentration'
  },
  'Instant of Power': {
    school: 'Evocation',
    range: 'Close',
    target: SpellTarget.OneAlly,
    durationFormula: '1 round'
  },
  'Inspirational Boost': {
    school: 'Enchantment',
    range: 'Personal',
    target: SpellTarget.Self,
    effects: [
      { status: 'Inspirational Boost', property: 'Inspire Courage', modifierType: 'Generic', value: 1 }
    ],
    durationFormula: '1 round'
  },
  'Command': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round'
  },
  'Glitterdust': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: '10-ft. radius spread',
    school: 'Conjuration',
    savingThrow: 'Will negates (blinding only)',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Cure Moderate Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Will half (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: (cl: number) => `2d8+${Math.min(cl, 10)}`
  },
  'Tongues': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Divination',
    savingThrow: 'Will negates (harmless)',
    sr: false,
    durationFormula: '10 min/level'
  },
  'Zone of Truth': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 min/level'
  },
  'Cure Serious Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Will half (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: (cl: number) => `3d8+${Math.min(cl, 15)}`
  },
  'Glibness': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: '10 min/level'
  },
  'Hesitate': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Drums of War': {
    school: 'Enchantment',
    range: 'Medium',
    target: SpellTarget.Party,
    durationFormula: '1 round/level'
  },
  'Sending': {
    school: 'Evocation',
    range: 'Unlimited',
    target: SpellTarget.OneCreature,
    durationFormula: '1 round'
  },
  'Mirror Image, Greater': {
    school: 'Illusion',
    range: 'Personal',
    target: SpellTarget.Self,
    durationFormula: '1 min/level'
  },
  'Lingering Chorus': {
    school: 'Illusion',
    range: 'Personal',
    target: SpellTarget.Self,
    durationFormula: '1 round/level'
  },
  'Mislead': {
    school: 'Illusion',
    range: 'Close',
    target: SpellTarget.Self,
    statusName: 'Invisible',
    durationFormula: '1 round/level'
  },
  'Daze': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round'
  },
  'Open/Close': {
    range: 'Close',
    target: SpellTarget.Object,
    school: 'Transmutation',
    savingThrow: 'Will negates (object)',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Read Magic': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Divination',
    savingThrow: 'None',
    sr: false,
    durationFormula: '10 min/level'
  },
  'Charm Person': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 hour/level'
  },
  'Color Spray': {
    range: '15 ft.',
    target: SpellTarget.Area,
    school: 'Illusion',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Comprehend Languages': {
    school: 'Divination',
    range: 'Personal',
    target: SpellTarget.Self,
    durationFormula: '10 min/level'
  },
  'Detect Secret Doors': {
    school: 'Divination',
    range: '60 ft.',
    target: SpellTarget.Area,
    durationFormula: '1 min/level'
  },
  'Disguise Self': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Illusion',
    effects: [
      { status: 'Disguise Self', property: 'Disguise', modifierType: 'Generic', value: 10 }
    ],
    durationFormula: '10 min/level'
  },
  'Hypnotism': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '2 min'
  },
  'Obscuring Mist': {
    range: '20 ft.',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 min/level'
  },
  'Rouse': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Enchantment',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Sleep': {
    range: 'Medium',
    target: SpellTarget.Area,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 min/level'
  },
  'Undetectable Alignment': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Abjuration',
    savingThrow: 'Will negates (object)',
    sr: true,
    durationFormula: '24 hours'
  },
  'Whelm': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Invisibility, Swift': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Illusion',
    statusName: 'Invisible',
    durationFormula: '1 round'
  },
  'Instant Diversion': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Illusion',
    durationFormula: '1 round'
  },
  'Blinding Color Surge': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Illusion',
    savingThrow: 'Will negates',
    sr: true,
    statusName: 'Invisible',
    durationFormula: '1 round'
  },
  'Blur': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Illusion',
    savingThrow: 'Will negates (harmless)',
    sr: true,
    durationFormula: '1 min/level'
  },
  'Daze Monster': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round'
  },
  'Detect Thoughts': {
    range: '60 ft.',
    target: SpellTarget.Area,
    school: 'Divination',
    savingThrow: 'Will negates',
    sr: false,
    durationFormula: '1 min/level'
  },
  'Fog Cloud': {
    range: 'Medium',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '10 min/level'
  },
  'Hypnotic Pattern': {
    range: 'Medium',
    target: SpellTarget.Area,
    school: 'Illusion',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: 2
  },
  'Invisibility': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Illusion',
    statusName: 'Invisible',
    durationFormula: '1 min/level'
  },
  'Knock': {
    range: 'Medium',
    target: SpellTarget.Object,
    school: 'Transmutation',
    durationFormula: 'instantaneous'
  },
  'Minor Image': {
    range: 'Long',
    target: SpellTarget.Area,
    school: 'Illusion',
    savingThrow: 'Will disbelief',
    sr: false,
    durationFormula: 2
  },
  'Mirror Image': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Illusion',
    durationFormula: '1 min/level'
  },
  'Misdirection': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Illusion',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 hour/level'
  },
  'See Invisibility': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Divination',
    durationFormula: '10 min/level'
  },
  'Silence': {
    range: 'Long',
    target: SpellTarget.Area,
    school: 'Illusion',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 min/level'
  },
  'Spider Climb': {
    school: 'Transmutation',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    effects: [
      { status: 'Spider Climb', property: 'Climb', modifierType: 'Racial', value: 8 }
    ],
    durationFormula: '10 min/level'
  },
  'Stay the Hand': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round'
  },
  'Touch of Idiocy': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'None',
    sr: true,
    durationFormula: '10 min/level'
  },
  'Vertigo': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Illusion',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Whelming Blast': {
    range: '30 ft.',
    target: SpellTarget.Area,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Arcane Sight': {
    school: 'Divination',
    range: 'Personal',
    target: SpellTarget.Self,
    durationFormula: '1 min/level'
  },
  'Clairaudience/Clairvoyance': {
    school: 'Divination',
    range: 'Long',
    target: SpellTarget.Area,
    durationFormula: '1 min/level'
  },
  'Crown of Veils': {
    school: 'Illusion',
    range: 'Personal',
    target: SpellTarget.Self,
    effects: [
      { status: 'Crown of Veils', property: 'Disguise', modifierType: 'Competence', value: 2 },
      { status: 'Crown of Veils', property: 'Hide', modifierType: 'Competence', value: 2 }
    ],
    durationFormula: '1 min/level'
  },
  'Deep Slumber': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 min/level'
  },
  'Dispel Magic': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Abjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Displacement': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Illusion',
    savingThrow: 'Will negates (harmless)',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Halt': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Transmutation',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round'
  },
  'Hold Person': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Inevitable Defeat': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Enchantment',
    savingThrow: 'Will partial',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Invisibility Sphere': {
    range: 'Touch',
    target: SpellTarget.Area,
    school: 'Illusion',
    statusName: 'Invisible',
    durationFormula: '1 min/level'
  },
  'Legion of Sentinels': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Illusion',
    durationFormula: '1 round/level'
  },
  'Major Image': {
    range: 'Long',
    target: SpellTarget.Area,
    school: 'Illusion',
    savingThrow: 'Will disbelief',
    sr: false,
    durationFormula: 3
  },
  'Nondetection': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Abjuration',
    durationFormula: '1 hour/level'
  },
  'Slow': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    targetDescription: (cl: number) => `Up to ${cl} creatures (no two > 30 ft. apart)`,
    maxTargets: (cl: number) => cl,
    school: 'Transmutation',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Vertigo Field': {
    range: 'Medium',
    target: SpellTarget.Area,
    school: 'Illusion',
    savingThrow: 'Fortitude partial',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Zone of Silence': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Illusion',
    durationFormula: '1 hour/level'
  },
  'Remove Fear': {
    school: 'Abjuration',
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    effects: [
      {
        status: 'Remove Fear',
        description: '+4 morale bonus on saving throws against fear effects; suppresses active fear effects for the duration.'
      }
    ],
    durationFormula: '10 min'
  },
  'Spiritual Weapon': {
    school: 'Evocation',
    range: 'Medium',
    target: SpellTarget.Area,
    durationFormula: '1 round/level'
  },
  'Greater Invisibility': {
    school: 'Illusion',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    statusName: 'Invisible',
    durationFormula: '1 round/level'
  },
  'Invisibility, Greater': {
    school: 'Illusion',
    range: 'Touch',
    target: SpellTarget.OneCreature,
    statusName: 'Invisible',
    durationFormula: '1 round/level'
  },
  'Keen Edge': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Transmutation',
    savingThrow: 'Will negates (harmless)',
    sr: true,
    requiresWeaponSelection: true,
    durationFormula: '10 min/level'
  },
  'Fireball': {
    range: 'Long',
    target: SpellTarget.Area,
    targetDescription: '20-ft. radius spread',
    school: 'Evocation',
    savingThrow: 'Reflex half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Cure Minor Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Will half (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: () => '1'
  },
  'Cure Critical Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Will half (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: (cl: number) => `4d8+${Math.min(cl, 20)}`
  },
  'Cure Light Wounds, Mass': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Conjuration',
    savingThrow: 'Will half (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: (cl: number) => `1d8+${Math.min(cl, 25)}`
  },
  'Cure Moderate Wounds, Mass': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Conjuration',
    savingThrow: 'Will half (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: (cl: number) => `2d8+${Math.min(cl, 30)}`
  },
  'Cure Serious Wounds, Mass': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Conjuration',
    savingThrow: 'Will half (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: (cl: number) => `3d8+${Math.min(cl, 35)}`
  },
  'Cure Critical Wounds, Mass': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Conjuration',
    savingThrow: 'Will half (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: (cl: number) => `4d8+${Math.min(cl, 40)}`
  },
  'Heal': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Will negates (harmless)',
    sr: true,
    durationFormula: 'instantaneous',
    isHealingSpell: true,
    healFormula: (cl: number) => `${Math.min(cl * 10, 150)}`
  },
  'Inflict Minor Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Necromancy',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Inflict Light Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Necromancy',
    savingThrow: 'Will half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Inflict Moderate Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Necromancy',
    savingThrow: 'Will half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Inflict Serious Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Necromancy',
    savingThrow: 'Will half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Inflict Critical Wounds': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Necromancy',
    savingThrow: 'Will half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Inflict Light Wounds, Mass': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Necromancy',
    savingThrow: 'Will half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Inflict Moderate Wounds, Mass': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Necromancy',
    savingThrow: 'Will half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Inflict Serious Wounds, Mass': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Necromancy',
    savingThrow: 'Will half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Inflict Critical Wounds, Mass': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Necromancy',
    savingThrow: 'Will half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Summon Nature\'s Ally I': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Summon Nature\'s Ally II': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Summon Nature\'s Ally III': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Summon Nature\'s Ally IV': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Summon Nature\'s Ally V': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Summon Nature\'s Ally VI': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Summon Nature\'s Ally VII': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Summon Nature\'s Ally VIII': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Summon Nature\'s Ally IX': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Meteor Swarm': {
    range: 'Long',
    target: SpellTarget.Area,
    school: 'Evocation',
    savingThrow: 'Reflex half',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Time Stop': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round'
  },
  'Implosion': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Evocation',
    savingThrow: 'Fortitude negates',
    sr: true,
    durationFormula: 'concentration'
  },
  'Miracle': {
    range: 'See text',
    target: SpellTarget.Special,
    school: 'Evocation',
    savingThrow: 'None',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Prismatic Sphere': {
    range: '10 ft.',
    target: SpellTarget.Area,
    school: 'Abjuration',
    savingThrow: 'See text',
    sr: false,
    durationFormula: '10 min/level'
  },
  // --- Spell Compendium / PHB II / Supplemental Wizard Spells (Nerixina Spellbook) ---
  'Caltrops': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Silent Portal': {
    range: 'Close',
    target: SpellTarget.Object,
    school: 'Illusion',
    savingThrow: 'Will negates (object)',
    sr: true,
    durationFormula: '1 hour/level'
  },
  'Amanuensis': {
    range: 'Close',
    target: SpellTarget.Object,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: '10 min/level'
  },
  'Launch Bolt': {
    range: '80 ft.',
    target: SpellTarget.Object,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Launch Item': {
    range: 'Medium',
    target: SpellTarget.Object,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Repair Minor Damage': {
    range: 'Touch',
    target: SpellTarget.Object,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Stick': {
    range: 'Touch',
    target: SpellTarget.Object,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Orb of Acid, Lesser': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Seething Eyebane': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Fortitude negates',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Wall of Smoke': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'Fortitude partial',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Blockade': {
    range: '0 ft.',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Corrosive Grasp': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Benign Transposition': {
    range: 'Medium',
    target: SpellTarget.MultipleCreatures,
    targetDescription: '2 willing creatures',
    maxTargets: 2,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'True Casting': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Divination',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round',
    effects: [
      { status: 'True Casting', description: '+10 insight bonus on your next caster level check to overcome spell resistance.' }
    ]
  },
  'Nerveskitter': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round',
    effects: [
      { status: 'Nerveskitter', property: 'InitiativeBonus', modifierType: 'Generic', value: 5 }
    ]
  },
  'Familiar Pocket': {
    range: 'Touch',
    target: SpellTarget.Object,
    school: 'Universal',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 hour/level'
  },
  'Cloud of Bewilderment': {
    range: 'Close',
    target: SpellTarget.Area,
    targetDescription: '10-ft. cube',
    school: 'Conjuration',
    savingThrow: 'Fortitude negates',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Cloud of Knives': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level',
    effects: [
      { status: 'Cloud of Knives', description: 'Free action each turn: release one knife (ranged attack using CL + Int mod, 1d6 + CL/3 max +5 piercing damage, 30 ft.).' }
    ]
  },
  'Baleful Transposition': {
    range: 'Medium',
    target: SpellTarget.MultipleCreatures,
    targetDescription: '2 creatures',
    maxTargets: 2,
    school: 'Conjuration',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Ashstar': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Fortitude negates',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Acid Arrow': {
    range: 'Long',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: (cl: number) => 1 + Math.floor(cl / 3)
  },
  'Heroics': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: true,
    durationFormula: '10 min/level',
    effects: [
      { status: 'Heroics', description: 'Target gains one Fighter bonus feat for which it meets the prerequisites (10 min/level).' }
    ]
  },
  'Anticipate Teleportation': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Abjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '24 hours'
  },
  'Bands of Steel': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Reflex partial',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Corpse Candle': {
    range: 'Close',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 min/level'
  },
  'Dimension Step': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    targetDescription: (cl: number) => `Up to ${Math.max(1, Math.floor(cl / 3))} willing creatures`,
    maxTargets: (cl: number) => Math.max(1, Math.floor(cl / 3)),
    school: 'Conjuration',
    savingThrow: 'None',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Mage Armor, Greater': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Will negates (harmless)',
    sr: false,
    durationFormula: '1 hour/level',
    effects: [
      { status: 'Mage Armor, Greater', property: 'ac', modifierType: 'Armor', value: 6 }
    ]
  },
  'Mestil\'s Acid Breath': {
    range: '15 ft.',
    target: SpellTarget.Area,
    targetDescription: '15-ft. cone-shaped burst',
    school: 'Conjuration',
    savingThrow: 'Reflex half',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Melf\'s Unicorn Arrow': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Alter Fortune': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Divination',
    savingThrow: 'None',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Solid Fog': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: '20-ft. radius spread, 20 ft. high',
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 min/level'
  },
  'Dimension Door': {
    range: 'Long',
    target: SpellTarget.Self,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Black Tentacles': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: '20-ft. radius spread',
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Bloodstar': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Fortitude negates',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Wall of Sand': {
    range: 'Medium',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Assay Spell Resistance': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Divination',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level',
    effects: [
      { status: 'Assay Spell Resistance', description: '+10 insight bonus on caster level checks to overcome the designated creature\'s spell resistance.' }
    ]
  },
  'Celerity': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Wall of Good': {
    range: 'Medium',
    target: SpellTarget.Area,
    school: 'Abjuration',
    savingThrow: 'None',
    sr: true,
    durationFormula: '1 min/level'
  },
  'Cloudkill': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: '20-ft. radius spread, 20 ft. high',
    school: 'Conjuration',
    savingThrow: 'Fortitude partial',
    sr: false,
    durationFormula: '1 min/level'
  },
  'Teleport': {
    range: 'Touch',
    target: SpellTarget.MultipleCreatures,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Wall of Stone': {
    range: 'Medium',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'See text',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Evacuation Rune': {
    range: 'Touch',
    target: SpellTarget.Object,
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '24 hours'
  },
  'Telepathic Bond': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    targetDescription: (cl: number) => `You + up to ${Math.max(1, Math.floor(cl / 3))} willing creatures (within 30 ft.)`,
    maxTargets: (cl: number) => 1 + Math.max(1, Math.floor(cl / 3)),
    school: 'Divination',
    savingThrow: 'None',
    sr: false,
    durationFormula: '10 min/level'
  },
  'Contact Other Plane': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Divination',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'concentration'
  },
  'Friend to Foe': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    school: 'Illusion',
    savingThrow: 'Will negates',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Shadow Evocation': {
    range: 'See text',
    target: SpellTarget.Special,
    school: 'Illusion',
    savingThrow: 'Will disbelief',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Overland Flight': {
    range: 'Personal',
    target: SpellTarget.Self,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 hour/level',
    effects: [
      { status: 'Overland Flight', description: 'Fly speed 40 ft. (average maneuverability) for 1 hour/level.' }
    ]
  },
  'Transmute Rock to Mud': {
    range: 'Medium',
    target: SpellTarget.Area,
    school: 'Transmutation',
    savingThrow: 'See text',
    sr: false,
    durationFormula: 'permanent'
  },
  'Antimagic Field': {
    range: '10 ft.',
    target: SpellTarget.Area,
    targetDescription: '10-ft. radius emanation centered on you',
    school: 'Abjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '10 min/level'
  },
  'Dispel Magic, Greater': {
    range: 'Medium',
    target: SpellTarget.Special,
    school: 'Abjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'True Seeing': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    school: 'Divination',
    savingThrow: 'Will negates (harmless)',
    sr: true,
    durationFormula: '1 min/level',
    effects: [
      { status: 'True Seeing', description: 'See through normal/magical darkness, secret doors, illusions, invisibility, and blur up to 120 ft.' }
    ]
  },
  'Tunnel Swallow': {
    range: 'Long',
    target: SpellTarget.Area,
    school: 'Conjuration',
    savingThrow: 'Reflex negates',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Freezing Fog': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: '20-ft. radius spread, 20 ft. high',
    school: 'Conjuration',
    savingThrow: 'Reflex negates',
    sr: false,
    durationFormula: '1 min/level'
  },
  'Acid Fog': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: '20-ft. radius spread, 20 ft. high',
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Disintegrate': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Transmutation',
    savingThrow: 'Fortitude partial',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Choking Cobwebs': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: '10-ft. radius spread',
    school: 'Conjuration',
    savingThrow: 'Fortitude negates',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Stun Ray': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    school: 'Conjuration',
    savingThrow: 'Fortitude partial',
    sr: true,
    durationFormula: 'instantaneous'
  },
  'Reverse Gravity': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: (cl: number) => `Up to ${Math.max(1, Math.floor(cl / 2))} 10-ft. cubes`,
    school: 'Transmutation',
    savingThrow: 'None',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Acid Splash': {
    range: 'Close',
    target: SpellTarget.OneCreature,
    targetDescription: 'One orb of acid (ranged touch, 1d3 acid)',
    school: 'Conjuration',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Feather Fall': {
    range: 'Close',
    target: SpellTarget.MultipleCreatures,
    targetDescription: (cl: number) => `Up to ${cl} freefalling objects or creatures (no two > 20 ft. apart)`,
    maxTargets: (cl: number) => cl,
    school: 'Transmutation',
    savingThrow: 'Will negates (harmless)',
    sr: true,
    durationFormula: '1 round/level'
  },
  'Identify': {
    range: 'Touch',
    target: SpellTarget.Object,
    targetDescription: 'One touched object',
    school: 'Divination',
    savingThrow: 'None',
    sr: false,
    durationFormula: 'instantaneous'
  },
  'Resist Energy': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    targetDescription: 'Creature touched (energy resistance 10/20/30)',
    school: 'Abjuration',
    savingThrow: 'Fortitude negates (harmless)',
    sr: true,
    durationFormula: '10 min/level'
  },
  'Web': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: '20-ft. radius spread',
    school: 'Conjuration',
    savingThrow: 'Reflex negates',
    sr: false,
    durationFormula: '10 min/level'
  },
  'Fly': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    targetDescription: 'Creature touched (fly speed 60 ft., good maneuverability)',
    school: 'Transmutation',
    savingThrow: 'Will negates (harmless)',
    sr: true,
    durationFormula: '1 min/level'
  },
  'Stinking Cloud': {
    range: 'Medium',
    target: SpellTarget.Area,
    targetDescription: '20-ft. radius spread, 20 ft. high',
    school: 'Conjuration',
    savingThrow: 'Fortitude negates',
    sr: false,
    durationFormula: '1 round/level'
  },
  'Stoneskin': {
    range: 'Touch',
    target: SpellTarget.OneCreature,
    targetDescription: (cl: number) => `Creature touched (DR 10/adamantine, max ${Math.min(150, cl * 10)} dmg)`,
    school: 'Abjuration',
    savingThrow: 'Will negates (harmless)',
    sr: true,
    durationFormula: '10 min/level'
  },
  'Dimensional Anchor': {
    range: 'Medium',
    target: SpellTarget.OneCreature,
    targetDescription: 'Ray (ranged touch, blocks extradimensional travel)',
    school: 'Abjuration',
    savingThrow: 'None',
    sr: true,
    durationFormula: '1 min/level'
  }
};

export function GetSpellData(spellName: string): SpellData | null {
  const { baseSpellName } = ParseMetamagicSpellName(spellName);
  return SpellsData[baseSpellName] || SpellsData[spellName] || null;
}

export function GetSpellTarget(spellName: string): SpellTarget | null {
  return GetSpellData(spellName)?.target || null;
}

export function GetSpellRange(spellName: string): SpellRange | null {
  return GetSpellData(spellName)?.range || null;
}

export function GetSpellRequiresWeaponSelection(spellName: string): boolean {
  return Boolean(GetSpellData(spellName)?.requiresWeaponSelection);
}

export function GetSpellSchool(spellName: string): SpellSchool | null {
  return GetSpellData(spellName)?.school || null;
}

export function GetSpellSavingThrow(spellName: string): string | null {
  return GetSpellData(spellName)?.savingThrow || null;
}

export function GetSpellSr(spellName: string): boolean | null {
  const data = GetSpellData(spellName);
  return typeof data?.sr === 'boolean' ? data.sr : null;
}

const READABLE_TARGET_LABELS: Record<string, string> = {
  Self: 'Self',
  OneAlly: 'One Ally',
  OneCreature: 'One Creature',
  Party: 'Party',
  MultipleCreatures: 'Multiple Creatures',
  Area: 'Area',
  Object: 'Object',
  Special: 'Special'
};

export interface ResolvedSpellRange {
  feet: number | null;
  text: string;
}

/**
 * Single source of truth for resolving a spell's range into both numeric feet
 * (for combat maps / range checks) and human-readable text (for UI popups),
 * automatically doubling Close/Medium/Long distances when Enlarge Spell ([Enlarged]) is applied.
 */
export function ResolveSpellRange(
  range: SpellRange | null | undefined,
  casterLevel: number,
  metamagicMods: string[] = []
): ResolvedSpellRange | null {
  if (!range) return null;
  const cl = Math.max(1, Math.floor(casterLevel || 1));
  const isEnlarged = metamagicMods.some(m => m.toLowerCase() === 'enlarged');
  const mult = isEnlarged ? 2 : 1;
  const suffix = isEnlarged ? ', Enlarged' : '';

  if (range === 'Close') {
    const feet = (25 + 5 * Math.floor(cl / 2)) * mult;
    return { feet, text: `Close (${feet} ft.${suffix})` };
  }
  if (range === 'Medium') {
    const feet = (100 + 10 * cl) * mult;
    return { feet, text: `Medium (${feet} ft.${suffix})` };
  }
  if (range === 'Long') {
    const feet = (400 + 40 * cl) * mult;
    return { feet, text: `Long (${feet} ft.${suffix})` };
  }
  if (range === 'Personal') {
    return { feet: 0, text: 'Personal' };
  }
  const fixedFeetMatch = range.match(/^(\d+(?:\.\d+)?)\s*ft\.?$/i);
  if (fixedFeetMatch) {
    return { feet: parseFloat(fixedFeetMatch[1]), text: range };
  }
  return { feet: null, text: range };
}

export function ResolveSpellRangeText(
  range: SpellRange | null | undefined,
  casterLevel: number,
  metamagicMods: string[] = []
): string | null {
  return ResolveSpellRange(range, casterLevel, metamagicMods)?.text ?? null;
}

/**
 * Resolves a spell's duration formula into a concise human-readable duration string at the given CL,
 * doubling duration when Extend Spell ([Extended]) is applied.
 */
export function ResolveSpellDurationText(
  spellName: string,
  casterLevel: number,
  metamagicMods: string[] = []
): string | null {
  const data = GetSpellData(spellName);
  if (!data || data.durationFormula === undefined) return null;
  return ResolveSpellDuration(data.durationFormula, casterLevel, metamagicMods).text;
}

export function ResolveSpellTargetText(
  spellName: string,
  casterLevel: number
): string | null {
  const data = GetSpellData(spellName);
  if (!data) return null;
  const cl = Math.max(1, Math.floor(casterLevel || 1));
  if (typeof data.targetDescription === 'function') {
    return data.targetDescription(cl);
  }
  if (typeof data.targetDescription === 'string' && data.targetDescription.trim()) {
    return data.targetDescription;
  }
  return READABLE_TARGET_LABELS[data.target] || data.target || null;
}

export function ResolveSpellMaxTargets(
  spellName: string,
  casterLevel: number
): number | null {
  const data = GetSpellData(spellName);
  if (!data || data.maxTargets === undefined) return null;
  const cl = Math.max(1, Math.floor(casterLevel || 1));
  const raw = typeof data.maxTargets === 'function' ? data.maxTargets(cl) : data.maxTargets;
  return typeof raw === 'number' && raw > 0 ? raw : null;
}

export function isOffensiveSavingThrow(savingThrow?: string | null): boolean {
  if (!savingThrow) return false;
  const lower = savingThrow.trim().toLowerCase();
  if (!lower || lower === 'none' || lower.includes('harmless')) {
    return false;
  }
  return true;
}

export function calculateSpellSaveDc(
  character: Readonly<ICharacter> | null | undefined,
  casterClassData: SpellCasterClassData,
  spellLevel: number,
  spellName: string
): { saveDc: number | null; saveDcString: string | null } {
  if (!spellName) return { saveDc: null, saveDcString: null };
  const parsedMeta = ParseMetamagicSpellName(spellName);
  const spellData = SpellsData[parsedMeta.baseSpellName] || SpellsData[spellName];
  if (!spellData || !isOffensiveSavingThrow(spellData.savingThrow)) {
    return { saveDc: null, saveDcString: null };
  }

  // Per D&D 3.5 PHB p. 88 & 95: only Heighten Spell raises effective spell level for Save DC;
  // other metamagic feats occupy a higher slot without raising the Save DC.
  const rawLevelNum = Math.max(0, isNaN(spellLevel) ? 0 : spellLevel);
  const levelNum = Math.max(0, rawLevelNum - parsedMeta.nonHeightenAdjustment);
  const abilityMod = casterClassData.ability ? casterClassData.ability.modifier : 0;
  const abilityName = casterClassData.ability ? casterClassData.ability.name : 'Ability';

  let focusBonus = 0;
  let focusEffectsStr = '';
  if (character && spellData.school) {
    const focusPropName = `spellFocus (${spellData.school})`;
    if (character.HasPropertyInitialized(focusPropName)) {
      const focusProp = character.GetModifiableProperty(focusPropName);
      focusBonus += focusProp.currentScore;
      if (focusProp.EffectsString) {
        focusEffectsStr += (focusEffectsStr ? ' ' : '') + focusProp.EffectsString;
      }
    }
  }

  if (character && character.HasPropertyInitialized('spellDcBonus')) {
    const globalProp = character.GetModifiableProperty('spellDcBonus');
    focusBonus += globalProp.currentScore;
    if (globalProp.EffectsString) {
      focusEffectsStr += (focusEffectsStr ? ' ' : '') + globalProp.EffectsString;
    }
  }

  const totalDc = 10 + levelNum + abilityMod + focusBonus;
  const abilitySign = abilityMod >= 0 ? '+' : '';
  const focusPart = focusEffectsStr ? ` ${focusEffectsStr}` : '';
  const saveDcString = `DC ${totalDc} (${spellData.savingThrow}): 10 base +${levelNum} spell level ${abilitySign}${abilityMod} ${abilityName} modifier${focusPart}`.trim();

  return { saveDc: totalDc, saveDcString };
}

// Register effects
const spellsEffectsForRegistration: Record<string, EffectData[]> = {};
Object.keys(SpellsData).forEach(spellName => {
  if (SpellsData[spellName].effects) {
    spellsEffectsForRegistration[spellName] = SpellsData[spellName].effects!;
  }
});
registerStatusEffects(spellsEffectsForRegistration);

class SpellCasterClassData {
  public className: string;
  public level: ModifiableProperty;
  public baseClassLevel: number;
  public ability: Ability | null;
  public spellSlots: number[];
  public bonusSlots: Record<string, number[]>;
  public spellSlotBreakdowns: string[];
  public subtitle?: string;
  public facets: Record<string, unknown>;
  public knownSpells: Record<string, KnownSpellEntry[]>;
  public preparedSpells: ParsedLevelSpellSlots;
  private specialPropsHandler?: (character: ICharacter, runtimeData: SpellCasterClassData) => void;
  private _specialPropsApplied = false;

  constructor(className: string, level: number, ability: Ability | null, config?: SpellCastingData, baseClassLevel = 0) {
    this.className = className;
    this.level = new ModifiableProperty(level, 'casterLevel ' + className);
    this.baseClassLevel = baseClassLevel;
    this.ability = ability;
    this.spellSlots = [];
    this.bonusSlots = {};
    this.spellSlotBreakdowns = [];
    this.facets = {};
    this.knownSpells = {};
    this.preparedSpells = {};
    this.specialPropsHandler = config?.AddSpecialProperties;
  }

  public AddSpecialProperties(character: ICharacter): void {
    if (this._specialPropsApplied) {
      return;
    }
    if (this.specialPropsHandler) {
      this._specialPropsApplied = true;
      this.specialPropsHandler(character, this);
    }
  }
}

class SpellCasting {
  public classSpellCastingData: Map<string, SpellCasterClassData>;
  private characterRef: Readonly<ICharacter> | null = null;

  constructor() {
    this.classSpellCastingData = new Map();
  }

  public refreshSpellMetadata(character: Readonly<ICharacter>): void {
    this.characterRef = character;
  }

  public isActive(): boolean {
    return this.classSpellCastingData.size > 0;
  }

  public GetSpellCasterClassData(className: string): SpellCasterClassData | null {
    return this.classSpellCastingData.get(className) || null;
  }

  public GetCasterLevel(className: string): ModifiableProperty {
    const data = this.classSpellCastingData.get(className);
    if (!data) {
      throw new Error(`Could not find class data for ${className} when trying to get its caster level.`);
    }
    return data.level;
  }

  public GetEffectiveCasterLevel(
    className: string,
    school?: SpellSchool | string | null,
    character?: Readonly<ICharacter> | null
  ): number {
    const baseCl = this.GetCasterLevel(className).currentScore;
    const charRef = character || this.characterRef;
    if (!charRef) return baseCl;
    const targetSchool = school || 'Universal';
    const propName = `casterLevelSchool (${targetSchool})`;
    if (charRef.HasPropertyInitialized(propName)) {
      return Math.max(1, baseCl + charRef.GetModifiableProperty(propName).currentScore);
    }
    return baseCl;
  }

  public AddSpellCasterClass(className: string, level: number, ability: Ability, config?: SpellCastingData, baseClassLevel = 0): void {
    const existing = this.classSpellCastingData.get(className);
    if (existing) {
      existing.level.applyPermanentEffect(level);
      if (baseClassLevel > 0) {
        existing.baseClassLevel += baseClassLevel;
      }
    } else {
      this.classSpellCastingData.set(className, new SpellCasterClassData(className, level, ability, config, baseClassLevel));
    }
  }

  public IsSpellPrepared(className: string, spellName: string, level: string): boolean {
    const spellCasterClassData = this.GetSpellCasterClassData(className);
    if (!spellCasterClassData) {
      return false;
    }
    const levelSpells = spellCasterClassData.preparedSpells[level];
    if (levelSpells) {
      return levelSpells.some(spellData => spellData.spellName === spellName && !spellData.isUsed);
    }
    return false;
  }

  public get state(): any {
    return {
      availableMetamagic: GetCharacterAvailableMetamagic(this.characterRef),
      classSpellCastingData: Array.from(this.classSpellCastingData.entries())
        .map(([className, casterClassData]) => ({
          className: className,
          level: casterClassData.level.currentScore,
          subtitle: casterClassData.subtitle,
          facets: Object.keys(casterClassData.facets).length > 0 ? casterClassData.facets : undefined,
          spellSlots: casterClassData.spellSlots,
          bonusSlots: Object.keys(casterClassData.bonusSlots).length > 0 ? casterClassData.bonusSlots : undefined,
          spellSlotBreakdowns: casterClassData.spellSlotBreakdowns,
          knownSpells: Object.fromEntries(
            Object.entries(casterClassData.knownSpells).map(([level, spells]) => {
              const levelNum = parseInt(level, 10) || 0;
              return [
                level,
                spells.map((s: any) => {
                  const name = typeof s === 'string' ? s : s.spellName;
                  const isValid = typeof s === 'string' ? true : s.isValid !== false;
                  const school = name ? GetSpellSchool(name) : null;
                  const casterLevel = this.GetEffectiveCasterLevel(className, school, this.characterRef);
                  const rawRange = name ? GetSpellRange(name) : null;
                  const parsedMeta = name ? ParseMetamagicSpellName(name) : null;
                  const metaMods = parsedMeta?.metamagicMods || [];
                  const resolvedRange = ResolveSpellRange(rawRange, casterLevel, metaMods);
                  const { saveDc, saveDcString } = name
                    ? calculateSpellSaveDc(this.characterRef, casterClassData, levelNum, name)
                    : { saveDc: null, saveDcString: null };
                  return {
                    spellName: name,
                    isValid: isValid,
                    range: rawRange,
                    rangeFeet: resolvedRange ? resolvedRange.feet : null,
                    rangeText: resolvedRange ? resolvedRange.text : null,
                    target: name ? GetSpellTarget(name) : null,
                    targetText: name ? ResolveSpellTargetText(name, casterLevel) : null,
                    maxTargets: name ? ResolveSpellMaxTargets(name, casterLevel) : null,
                    durationText: name ? ResolveSpellDurationText(name, casterLevel, metaMods) : null,
                    sr: name ? GetSpellSr(name) : null,
                    school,
                    casterLevel,
                    savingThrow: name ? GetSpellSavingThrow(name) : null,
                    saveDc,
                    saveDcString,
                    requiresWeaponSelection: name ? GetSpellRequiresWeaponSelection(name) : false
                  };
                })
              ];
            })
          ),
          preparedSpells: Object.fromEntries(
            Object.entries(casterClassData.preparedSpells).map(([level, spells]) => {
              const levelNum = parseInt(level, 10) || 0;
              const conversionOptions = GetSpontaneousConversionOptions(className, levelNum, level);
              return [
                level,
                spells.map(({ spellName, isUsed, isEmpty, isValid }) => {
                  const school = spellName ? GetSpellSchool(spellName) : null;
                  const casterLevel = this.GetEffectiveCasterLevel(className, school, this.characterRef);
                  const rawRange = spellName ? GetSpellRange(spellName) : null;
                  const { saveDc, saveDcString } = spellName
                    ? calculateSpellSaveDc(this.characterRef, casterClassData, levelNum, spellName)
                    : { saveDc: null, saveDcString: null };
                  const parsedMeta = spellName ? ParseMetamagicSpellName(spellName) : null;
                  const metaMods = parsedMeta?.metamagicMods || [];
                  const resolvedRange = ResolveSpellRange(rawRange, casterLevel, metaMods);
                  return {
                    spell: spellName,
                    used: isUsed,
                    isEmpty,
                    isValid,
                    range: rawRange,
                    rangeFeet: resolvedRange ? resolvedRange.feet : null,
                    rangeText: resolvedRange ? resolvedRange.text : null,
                    target: spellName ? GetSpellTarget(spellName) : null,
                    targetText: spellName ? ResolveSpellTargetText(spellName, casterLevel) : null,
                    maxTargets: spellName ? ResolveSpellMaxTargets(spellName, casterLevel) : null,
                    durationText: spellName ? ResolveSpellDurationText(spellName, casterLevel, metaMods) : null,
                    sr: spellName ? GetSpellSr(spellName) : null,
                    school,
                    casterLevel,
                    savingThrow: spellName ? GetSpellSavingThrow(spellName) : null,
                    saveDc,
                    saveDcString,
                    metamagicMods: metaMods.length > 0 ? metaMods : undefined,
                    spontaneousConversionOptions: conversionOptions.length > 0 ? conversionOptions : undefined,
                    requiresWeaponSelection: spellName ? GetSpellRequiresWeaponSelection(spellName) : false
                  };
                })
              ];
            })
          ),
          preparation: ClassesData.get(className)?.spellCastingData?.preparation || 'Prepared'
        }))
    };
  }

  public updateSpellsData(character: ICharacter): void {
    this.characterRef = character;
    this.classSpellCastingData.forEach((casterClassData, casterClassName) => {
      const classData = ClassesData.get(casterClassName);
      if (!classData || !classData.spellCastingData) return;

      const classSpellcastingData = classData.spellCastingData;
      const classLevel = casterClassData.baseClassLevel;
      const slotTableLevel = (classSpellcastingData.GetCasterLevelAddition && classLevel > 0)
        ? classLevel
        : casterClassData.level.score;
      const baseSlots = classSpellcastingData.spellSlots[slotTableLevel];
      if (!baseSlots) return;

      casterClassData.spellSlots = baseSlots.map(v => (v < 0 ? 0 : v));
      const bonusSpells = casterClassData.ability ? getBonusSpells(casterClassData.ability.modifier) : new Array(10).fill(0);

      const slotPools = getBookedSlotPools(character, casterClassName);
      casterClassData.subtitle = getBookedCasterSubtitle(character, casterClassName);
      casterClassData.facets = getBookedCasterFacets(character, casterClassName);
      casterClassData.bonusSlots = {};
      casterClassData.spellSlotBreakdowns = new Array(10).fill('');
      for (const pool of slotPools) {
        casterClassData.bonusSlots[pool.poolKey] = new Array(10).fill(0);
      }

      casterClassData.spellSlots.forEach((_spellSlot, index) => {
        const rawBase = baseSlots[index];
        const isHalfCasterBonusOnly = Boolean(classSpellcastingData.GetCasterLevelAddition) && rawBase === 0 && index > 0;
        const isUnlocked = rawBase > 0 || isHalfCasterBonusOnly || (
          classSpellcastingData.spellsKnown &&
          classSpellcastingData.spellsKnown[slotTableLevel] &&
          classSpellcastingData.spellsKnown[slotTableLevel][index] > 0
        );
        if (isUnlocked) {
          const basePart = Math.max(0, rawBase);
          const abilityBonus = bonusSpells[index] || 0;
          casterClassData.spellSlots[index] += abilityBonus;

          const generalParts: string[] = [`${basePart} base (${casterClassName} ${slotTableLevel})`];
          if (abilityBonus > 0 && casterClassData.ability) {
            generalParts.push(`+${abilityBonus} (${casterClassData.ability.name} ${casterClassData.ability.currentScore})`);
          }

          const poolParts: string[] = [];
          let poolTotal = 0;
          for (const pool of slotPools) {
            if (index >= pool.minSpellLevel) {
              const label = pool.sourceLabel || pool.poolKey;
              if (pool.generalSlotDelta !== 0) {
                const sign = pool.generalSlotDelta > 0 ? '+' : '';
                generalParts.push(`${sign}${pool.generalSlotDelta} (${label})`);
              }
              casterClassData.spellSlots[index] = Math.max(0, casterClassData.spellSlots[index] + pool.generalSlotDelta);
              casterClassData.bonusSlots[pool.poolKey][index] = pool.bonusSlotsPerLevel;
              if (pool.bonusSlotsPerLevel > 0) {
                poolTotal += pool.bonusSlotsPerLevel;
                poolParts.push(`+ ${pool.bonusSlotsPerLevel} ${pool.poolKey} (${label})`);
              }
            }
          }

          const generalFinal = casterClassData.spellSlots[index];
          if (poolParts.length > 0) {
            const totalSlots = generalFinal + poolTotal;
            casterClassData.spellSlotBreakdowns[index] =
              `Level ${index}: ${generalFinal} general (${generalParts.join(' ')}) ${poolParts.join(' ')} = ${totalSlots} total`;
          } else {
            casterClassData.spellSlotBreakdowns[index] =
              `Level ${index}: ${generalFinal} slot${generalFinal !== 1 ? 's' : ''} (${generalParts.join(' ')})`;
          }
        }
      });

      let maxSpellLevel = -1;
      for (let i = casterClassData.spellSlots.length - 1; i >= 0; i--) {
        if (casterClassData.spellSlots[i] > 0) {
          maxSpellLevel = i;
          break;
        }
      }
      const facetDomains = Array.isArray(casterClassData.facets['domains'])
        ? (casterClassData.facets['domains'] as string[])
        : [];
      casterClassData.knownSpells = classSpellcastingData.getKnownSpells ? classSpellcastingData.getKnownSpells(character, maxSpellLevel, facetDomains) : {};
    });
  }

  public updatePreparedSpells(preparedSpells: Record<string, Record<string, SpellSlotData[]>>, character: Readonly<ICharacter>): void {
    this.classSpellCastingData.forEach((casterClassData, casterClassName) => {
      const classPrepared = preparedSpells[casterClassName];
      if (classPrepared) {
        const slotPools = getBookedSlotPools(character, casterClassName);
        const facetDomains = Array.isArray(casterClassData.facets['domains'])
          ? (casterClassData.facets['domains'] as string[])
          : [];
        const updatedLevelSlots: Record<string, SpellSlotData[]> = {};
        Object.entries(classPrepared).forEach(([levelName, slots]) => {
          const levelNum = parseInt(levelName) || 0;
          updatedLevelSlots[levelName] = slots.map(slot => {
            if (slot.isEmpty) {
              return { ...slot, isValid: true };
            }
            const { extractedName, isValid } = ExtractAndValidateSpell(
              casterClassName,
              levelNum,
              levelName,
              slot.spellName,
              facetDomains,
              slotPools
            );
            return {
              ...slot,
              spellName: extractedName,
              isValid: isValid
            };
          });
        });
        casterClassData.preparedSpells = updatedLevelSlots as any;
      }
    });
  }
}

function getBonusSpells(modifier: number): number[] {
  const bonusSpells = new Array(10).fill(0);
  if (modifier > 0) {
    for (let level = 1; level < 10; level++) {
      if (modifier >= level) {
        const effectiveModifier = modifier - level;
        bonusSpells[level] = Math.floor(effectiveModifier / 4) + 1;
      }
    }
  }
  return bonusSpells;
}

export function normalizeQuotes(str: string): string {
  return str.replace(/[\u2018\u2019]/g, '\'').replace(/[\u201C\u201D]/g, '"');
}

let cachedSpellsDataKeyCount = -1;
let cachedSpellsDataNormalizedMap = new Map<string, string>();

function getNormalizedSpellsDataKeyMap(): Map<string, string> {
  const keys = Object.keys(SpellsData);
  if (keys.length !== cachedSpellsDataKeyCount) {
    cachedSpellsDataNormalizedMap = new Map<string, string>();
    for (const key of keys) {
      cachedSpellsDataNormalizedMap.set(normalizeQuotes(key).toLowerCase(), key);
    }
    cachedSpellsDataKeyCount = keys.length;
  }
  return cachedSpellsDataNormalizedMap;
}

export function ExtractAndValidateSpell(
  casterClassName: string,
  spellLevel: number,
  spellLevelName: string,
  spellLineText: string,
  domains: string[] = [],
  slotPools: SlotPoolHook[] = []
): { extractedName: string; isValid: boolean; baseSpellName?: string; metamagicMods?: string[]; slotAdjustment?: number } {
  if (typeof spellLineText !== 'string') {
    return { extractedName: '', isValid: false };
  }
  const cleanLine = spellLineText.trim();
  if (cleanLine === '') {
    return { extractedName: '', isValid: true };
  }

  const parsedMeta = ParseMetamagicSpellName(cleanLine);
  const effectiveLine = parsedMeta.baseSpellName;
  const maxAllowedBaseLevel = spellLevel - parsedMeta.slotAdjustment;

  if (parsedMeta.metamagicMods.length > 0 && (effectiveLine === '' || maxAllowedBaseLevel < 0)) {
    return {
      extractedName: cleanLine,
      isValid: false,
      baseSpellName: effectiveLine,
      metamagicMods: parsedMeta.metamagicMods,
      slotAdjustment: parsedMeta.slotAdjustment
    };
  }

  const classData = ClassesData.get(casterClassName);
  const hasStaticSpells = classData && classData.spellCastingData && classData.spellCastingData.spells && Object.keys(classData.spellCastingData.spells).length > 0;

  let candidateSpells: string[] = [];

  if (hasStaticSpells) {
    // Prepared caster: must be in the class static list/domains AND fit within (spellLevel - slotAdjustment)
    const casterClassSpells = classData!.spellCastingData!.spells!;
    const correctSpells: string[] = [];
    if (spellLevelName.includes('domain')) {
      if (maxAllowedBaseLevel >= 1) {
        domains.forEach(domain => {
          if (classData!.domainsData && classData!.domainsData[domain]) {
            correctSpells.push(...classData!.domainsData[domain].spells.slice(0, maxAllowedBaseLevel));
          }
        });
      }
    } else {
      for (let level = 0; level <= maxAllowedBaseLevel; level++) {
        if (casterClassSpells[level]) {
          correctSpells.push(...casterClassSpells[level]);
        }
      }
    }
    const poolSuffixMatch = spellLevelName.match(/-\s*([a-z][a-z\s]*)$/i);
    const poolKey = poolSuffixMatch ? poolSuffixMatch[1].trim().toLowerCase() : null;
    const matchedPool = poolKey ? slotPools.find(p => p.poolKey === poolKey) : undefined;
    const specialistSchoolMatch = !matchedPool && poolKey
      ? poolKey.match(/^(abjuration|conjuration|divination|enchantment|evocation|illusion|necromancy|transmutation)$/i)
      : null;
    const requiredSpecialistSchool = specialistSchoolMatch ? specialistSchoolMatch[1].toLowerCase() : null;

    const dbKeyMap = getNormalizedSpellsDataKeyMap();
    candidateSpells = correctSpells.map(spell => {
      const normalizedSpell = normalizeQuotes(spell).toLowerCase();
      return dbKeyMap.get(normalizedSpell) || spell;
    }).filter(key => {
      if (key === '') return false;
      if (matchedPool?.validateSpell) {
        return matchedPool.validateSpell(key, maxAllowedBaseLevel);
      }
      if (requiredSpecialistSchool) {
        const spellSchool = GetSpellSchool(key);
        if (spellSchool && spellSchool.toLowerCase() !== requiredSpecialistSchool) {
          return false;
        }
      }
      return true;
    });
  } else {
    // Spontaneous caster: candidates are all implemented database spells
    candidateSpells = Object.keys(SpellsData);
  }

  // Sort candidates by length descending
  const sortedCandidates = [...candidateSpells].sort((a, b) => b.length - a.length);

  const normalizedLine = normalizeQuotes(effectiveLine).toLowerCase();
  const metaPrefix = parsedMeta.metamagicMods.length > 0
    ? parsedMeta.metamagicMods.map(m => `[${m}]`).join(' ') + ' '
    : '';

  for (const candidate of sortedCandidates) {
    const normalizedCandidate = normalizeQuotes(candidate).toLowerCase();
    if (normalizedLine.startsWith(normalizedCandidate)) {
      const matchLength = candidate.length;
      if (effectiveLine.length === matchLength || !/[a-zA-Z0-9]/.test(effectiveLine.charAt(matchLength))) {
        return {
          extractedName: `${metaPrefix}${candidate}`,
          isValid: true,
          baseSpellName: candidate,
          metamagicMods: parsedMeta.metamagicMods,
          slotAdjustment: parsedMeta.slotAdjustment
        };
      }
    }
  }

  // Keep the original string as the name, but mark it invalid
  return {
    extractedName: cleanLine,
    isValid: false,
    baseSpellName: effectiveLine,
    metamagicMods: parsedMeta.metamagicMods,
    slotAdjustment: parsedMeta.slotAdjustment
  };
}

export { SpellsData, SpellCasterClassData, SpellCasting };
