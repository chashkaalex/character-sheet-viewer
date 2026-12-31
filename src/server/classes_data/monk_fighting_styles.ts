import { ICharacter } from '../character/icharacter';
import { EffectData } from '../character/state/effects';

export interface MonkFightingStylePrereq {
  skill: string;
  minRanks: number;
}

export interface MonkFightingStyleData {
  name: string;
  /** 1st-level +2 skill bonus */
  skillBonus: { skill: string; value: number };
  /** Bonus feats granted at Monk levels 1, 2, and 6 (if not already listed in Feats) */
  bonusFeatsByLevel: { 1: string; 2: string; 6: string };
  /** 6th-level bonus ability (requires Monk 6 + skill rank prerequisites) */
  level6Ability: {
    prerequisites: MonkFightingStylePrereq[];
    description: string;
    effects: EffectData[];
  };
}

/**
 * Unearthed Arcana (p. 52) / d20 SRD Monk Fighting Styles.
 */
export const MonkFightingStyles: Record<string, MonkFightingStyleData> = {
  'Hand and Foot': {
    name: 'Hand and Foot',
    skillBonus: { skill: 'Balance', value: 2 },
    bonusFeatsByLevel: { 1: 'Stunning Fist', 2: 'Deflect Arrows', 6: 'Improved Trip' },
    level6Ability: {
      prerequisites: [
        { skill: 'Balance', minRanks: 9 },
        { skill: 'Tumble', minRanks: 4 }
      ],
      description: 'Hand and Foot (Lvl 6): +2 bonus on attacks of opportunity against bull rush or trip attempts, and +4 bonus on Strength or Dexterity checks to resist being tripped or bull rushed.',
      effects: [
        { status: 'Hand and Foot', property: 'Trip (Defense)', modifierType: 'Generic', value: 4 },
        { status: 'Hand and Foot', property: 'Bull rush (Defense)', modifierType: 'Generic', value: 4 }
      ]
    }
  },
  'Cobra Strike': {
    name: 'Cobra Strike',
    skillBonus: { skill: 'Escape Artist', value: 2 },
    bonusFeatsByLevel: { 1: 'Dodge', 2: 'Mobility', 6: 'Spring Attack' },
    level6Ability: {
      prerequisites: [
        { skill: 'Escape Artist', minRanks: 9 },
        { skill: 'Balance', minRanks: 4 }
      ],
      description: 'Cobra Strike (Lvl 6): Dodge bonus to AC against your chosen Dodge target increases to +2.',
      effects: []
    }
  },
  'Denying Stance': {
    name: 'Denying Stance',
    skillBonus: { skill: 'Tumble', value: 2 },
    bonusFeatsByLevel: { 1: 'Improved Grapple', 2: 'Combat Reflexes', 6: 'Improved Disarm' },
    level6Ability: {
      prerequisites: [{ skill: 'Tumble', minRanks: 9 }],
      description: 'Denying Stance (Lvl 6): +2 bonus on melee attack rolls and AC against any opponent you have disarmed or grappled during the encounter.',
      effects: []
    }
  },
  'Invisible Eye': {
    name: 'Invisible Eye',
    skillBonus: { skill: 'Listen', value: 2 },
    bonusFeatsByLevel: { 1: 'Combat Reflexes', 2: 'Lightning Reflexes', 6: 'Blind-Fight' },
    level6Ability: {
      prerequisites: [{ skill: 'Listen', minRanks: 9 }],
      description: 'Invisible Eye (Lvl 6): Retain Dexterity bonus to AC even when attacked by invisible opponents or caught flat-footed.',
      effects: []
    }
  },
  'Overwhelming Attack': {
    name: 'Overwhelming Attack',
    skillBonus: { skill: 'Intimidate', value: 2 },
    bonusFeatsByLevel: { 1: 'Power Attack', 2: 'Improved Bull Rush', 6: 'Improved Overrun' },
    level6Ability: {
      prerequisites: [{ skill: 'Intimidate', minRanks: 9 }],
      description: 'Overwhelming Attack (Lvl 6): +4 bonus on Intimidate checks to demoralize an opponent in combat.',
      effects: []
    }
  },
  'Passive Way': {
    name: 'Passive Way',
    skillBonus: { skill: 'Bluff', value: 2 },
    bonusFeatsByLevel: { 1: 'Combat Expertise', 2: 'Improved Trip', 6: 'Improved Feint' },
    level6Ability: {
      prerequisites: [
        { skill: 'Bluff', minRanks: 9 },
        { skill: 'Sense Motive', minRanks: 4 }
      ],
      description: 'Passive Way (Lvl 6): +4 bonus on Bluff checks to feint and on Strength checks to trip an opponent who missed you with a melee attack.',
      effects: []
    }
  },
  'Sleeping Tiger': {
    name: 'Sleeping Tiger',
    skillBonus: { skill: 'Hide', value: 2 },
    bonusFeatsByLevel: { 1: 'Weapon Finesse', 2: 'Improved Initiative', 6: 'Improved Sunder' },
    level6Ability: {
      prerequisites: [
        { skill: 'Hide', minRanks: 9 },
        { skill: 'Move Silently', minRanks: 4 }
      ],
      description: 'Sleeping Tiger (Lvl 6): Deal +1d6 extra damage against flat-footed opponents.',
      effects: []
    }
  },
  'Undying Way': {
    name: 'Undying Way',
    skillBonus: { skill: 'Concentration', value: 2 },
    bonusFeatsByLevel: { 1: 'Toughness', 2: 'Endurance', 6: 'Diehard' },
    level6Ability: {
      prerequisites: [{ skill: 'Concentration', minRanks: 9 }],
      description: 'Undying Way (Lvl 6): Gain DR equal to Wisdom modifier (min DR 1/-) when below 0 hit points.',
      effects: []
    }
  }
};

/**
 * Parses a Monk's Fighting Style from the character's Special Abilities section.
 * Recognizes formats like:
 *   - "Martial School (Hand and Foot)"
 *   - "Fighting Style (Hand and Foot)"
 *   - "Monk Fighting Style (Hand and Foot)"
 */
export function parseMonkFightingStyle(character: Readonly<ICharacter>): string | null {
  const lines = character.sectionLines?.['Special Abilities'] || [];
  const styleKeys = Object.keys(MonkFightingStyles);

  for (const rawLine of lines) {
    const clean = rawLine.trim();
    if (!clean) continue;

    // Match explicit "Martial School (<Style>)" or "Fighting Style (<Style>)"
    const parenMatch = clean.match(/(?:martial\s+school|(?:monk\s+)?fighting\s+style)\s*\(([^)]+)\)/i);
    if (parenMatch) {
      const candidate = parenMatch[1].trim().toLowerCase();
      const matched = styleKeys.find(k => k.toLowerCase() === candidate);
      if (matched) return matched;
    }

    // Fallback: line directly names a known fighting style
    const stripped = clean.replace(/[,.;]+$/, '').trim().toLowerCase();
    const directMatch = styleKeys.find(k => k.toLowerCase() === stripped);
    if (directMatch) return directMatch;
  }

  return null;
}

/**
 * Checks whether the character meets all base skill rank prerequisites for a style's 6th-level ability.
 */
export function meetsStylePrerequisites(character: Readonly<ICharacter>, prereqs: MonkFightingStylePrereq[]): boolean {
  for (const prereq of prereqs) {
    const skill = (character.skills || []).find(
      s => s.name.toLowerCase() === prereq.skill.toLowerCase()
    );
    const baseRanks = skill ? skill.score : 0;
    if (baseRanks < prereq.minRanks) {
      return false;
    }
  }
  return true;
}

/**
 * Returns the virtual bonus feat names granted by a fighting style at the given Monk level.
 */
export function getMonkFightingStyleBonusFeats(styleName: string, monkLevel: number): string[] {
  const style = MonkFightingStyles[styleName];
  if (!style || monkLevel <= 0) return [];
  const feats: string[] = [];
  if (monkLevel >= 1) feats.push(style.bonusFeatsByLevel[1]);
  if (monkLevel >= 2) feats.push(style.bonusFeatsByLevel[2]);
  if (monkLevel >= 6) feats.push(style.bonusFeatsByLevel[6]);
  return feats;
}

/**
 * Returns the mechanical and descriptive EffectData entries granted by a Monk Fighting Style
 * for the given Monk level and character skill ranks.
 */
export function getMonkFightingStyleEffects(
  styleName: string,
  monkLevel: number,
  character: Readonly<ICharacter>
): EffectData[] {
  const style = MonkFightingStyles[styleName];
  if (!style || monkLevel <= 0) return [];

  const effects: EffectData[] = [];

  // Level 1+: +2 skill bonus
  effects.push({
    status: `Fighting Style (${style.name})`,
    property: style.skillBonus.skill,
    modifierType: 'Generic',
    value: style.skillBonus.value
  });

  // Level 6+: Bonus ability if skill rank prerequisites are met (evaluated lazily during RESOLVING)
  if (monkLevel >= 6) {
    effects.push({
      status: `Fighting Style (${style.name})`,
      description: style.level6Ability.description
    });
    for (const eff of style.level6Ability.effects) {
      if ('property' in eff && 'value' in eff && typeof eff.value === 'number' && 'modifierType' in eff) {
        effects.push({
          status: eff.status,
          property: eff.property,
          modifierType: eff.modifierType,
          valueResolver: (char: Readonly<ICharacter>) =>
            meetsStylePrerequisites(char, style.level6Ability.prerequisites) ? eff.value : 0
        });
      } else {
        effects.push(eff);
      }
    }
  }

  return effects;
}
