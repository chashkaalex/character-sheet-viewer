/**
 * Independent D&D 3.5 Core Rulebook (PHB / DMG) Mathematical Oracle.
 *
 * Zero imports from `src/server/` — used by Full-Lifecycle Gold-Standard tests
 * to cross-verify DMG Chapter 4 (pp. 114–126) NPC progressions and ensure
 * expected values are never circularly derived from application code.
 */

export type BabProgression = 'full' | 'threeQuarters' | 'half';
export type SaveProgression = 'good' | 'poor';

/** PHB Table 3-2: Experience and Level-Dependent Benefits */
export function oracleXpForLevel(level: number): number {
  if (level <= 1) return 0;
  return level * (level - 1) * 500;
}

/** PHB Table 1-1: Ability Modifiers */
export function oracleAbilityMod(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** PHB Table 3-1: Base Attack Bonus progressions */
export function oracleBab(progression: BabProgression, level: number): number {
  switch (progression) {
    case 'full':
      return level;
    case 'threeQuarters':
      return Math.floor((level * 3) / 4);
    case 'half':
      return Math.floor(level / 2);
  }
}

/** Formats full-attack iterative bonuses (e.g. "+18/+13/+8") per PHB p. 22 & p. 143 */
export function oracleIterativeAttackString(bab: number, totalFirstAttackBonus: number): string {
  const numAttacks = bab <= 0 ? 1 : Math.min(4, Math.floor((bab - 1) / 5) + 1);
  const parts: string[] = [];
  for (let i = 0; i < numAttacks; i++) {
    const bonus = totalFirstAttackBonus - i * 5;
    parts.push(bonus >= 0 ? `+${bonus}` : `${bonus}`);
  }
  return parts.join('/');
}

/** PHB Table 3-1: Base Save Bonus progressions */
export function oracleBaseSave(progression: SaveProgression, level: number): number {
  return progression === 'good' ? 2 + Math.floor(level / 2) : Math.floor(level / 3);
}

/** PHB Table 1-1: Bonus Spells per Day (indices 0..9; 0th-level cantrips/orisons never get bonus spells) */
export function oracleBonusSpells(abilityMod: number): number[] {
  const bonus = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  if (abilityMod <= 0) return bonus;
  for (let spellLvl = 1; spellLvl <= 9; spellLvl++) {
    if (abilityMod >= spellLvl) {
      bonus[spellLvl] = Math.floor((abilityMod - spellLvl) / 4) + 1;
    }
  }
  return bonus;
}

/** PHB Table 3-6 (p. 32): Cleric Base Spells per Day (excluding +1 domain slot on levels 1..9) */
export const PHB_CLERIC_BASE_SLOTS: ReadonlyArray<ReadonlyArray<number>> = [
  /*  0 */ [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  /*  1 */ [3, 1, 0, 0, 0, 0, 0, 0, 0, 0],
  /*  2 */ [4, 2, 0, 0, 0, 0, 0, 0, 0, 0],
  /*  3 */ [4, 2, 1, 0, 0, 0, 0, 0, 0, 0],
  /*  4 */ [5, 3, 2, 0, 0, 0, 0, 0, 0, 0],
  /*  5 */ [5, 3, 2, 1, 0, 0, 0, 0, 0, 0],
  /*  6 */ [5, 3, 3, 2, 0, 0, 0, 0, 0, 0],
  /*  7 */ [6, 4, 3, 2, 1, 0, 0, 0, 0, 0],
  /*  8 */ [6, 4, 3, 3, 2, 0, 0, 0, 0, 0],
  /*  9 */ [6, 4, 4, 3, 2, 1, 0, 0, 0, 0],
  /* 10 */ [6, 4, 4, 3, 3, 2, 0, 0, 0, 0],
  /* 11 */ [6, 5, 4, 4, 3, 2, 1, 0, 0, 0],
  /* 12 */ [6, 5, 4, 4, 3, 3, 2, 0, 0, 0],
  /* 13 */ [6, 5, 5, 4, 4, 3, 2, 1, 0, 0],
  /* 14 */ [6, 5, 5, 4, 4, 3, 3, 2, 0, 0],
  /* 15 */ [6, 5, 5, 5, 4, 4, 3, 2, 1, 0],
  /* 16 */ [6, 5, 5, 5, 4, 4, 3, 3, 2, 0],
  /* 17 */ [6, 5, 5, 5, 5, 4, 4, 3, 2, 1],
  /* 18 */ [6, 5, 5, 5, 5, 4, 4, 3, 3, 2],
  /* 19 */ [6, 5, 5, 5, 5, 5, 4, 4, 3, 3],
  /* 20 */ [6, 5, 5, 5, 5, 5, 4, 4, 4, 4]
];

/** PHB Table 3-18 (p. 55): Wizard Base Spells per Day */
export const PHB_WIZARD_BASE_SLOTS: ReadonlyArray<ReadonlyArray<number>> = [
  /*  0 */ [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  /*  1 */ [3, 1, 0, 0, 0, 0, 0, 0, 0, 0],
  /*  2 */ [4, 2, 0, 0, 0, 0, 0, 0, 0, 0],
  /*  3 */ [4, 2, 1, 0, 0, 0, 0, 0, 0, 0],
  /*  4 */ [4, 3, 2, 0, 0, 0, 0, 0, 0, 0],
  /*  5 */ [4, 3, 2, 1, 0, 0, 0, 0, 0, 0],
  /*  6 */ [4, 3, 3, 2, 0, 0, 0, 0, 0, 0],
  /*  7 */ [4, 4, 3, 2, 1, 0, 0, 0, 0, 0],
  /*  8 */ [4, 4, 3, 3, 2, 0, 0, 0, 0, 0],
  /*  9 */ [4, 4, 4, 3, 2, 1, 0, 0, 0, 0],
  /* 10 */ [4, 4, 4, 3, 3, 2, 0, 0, 0, 0],
  /* 11 */ [4, 4, 4, 4, 3, 2, 1, 0, 0, 0],
  /* 12 */ [4, 4, 4, 4, 3, 3, 2, 0, 0, 0],
  /* 13 */ [4, 4, 4, 4, 4, 3, 2, 1, 0, 0],
  /* 14 */ [4, 4, 4, 4, 4, 3, 3, 2, 0, 0],
  /* 15 */ [4, 4, 4, 4, 4, 4, 3, 2, 1, 0],
  /* 16 */ [4, 4, 4, 4, 4, 4, 3, 3, 2, 0],
  /* 17 */ [4, 4, 4, 4, 4, 4, 4, 3, 2, 1],
  /* 18 */ [4, 4, 4, 4, 4, 4, 4, 3, 3, 2],
  /* 19 */ [4, 4, 4, 4, 4, 4, 4, 4, 3, 3],
  /* 20 */ [4, 4, 4, 4, 4, 4, 4, 4, 4, 4]
];

/**
 * Computes non-domain daily spell slots `[0..9]` (base + bonus spells for unlocked levels)
 * for Cleric or Wizard at `classLevel` with `totalAbilityScore`.
 */
export function oracleRegularSlotsPerDay(
  casterClass: 'Cleric' | 'Wizard',
  classLevel: number,
  totalAbilityScore: number
): number[] {
  const table = casterClass === 'Cleric' ? PHB_CLERIC_BASE_SLOTS : PHB_WIZARD_BASE_SLOTS;
  const baseRow = table[classLevel] || table[0];
  const bonus = oracleBonusSpells(oracleAbilityMod(totalAbilityScore));
  return baseRow.map((baseCount, spellLvl) => {
    if (baseCount <= 0) return 0;
    return baseCount + (spellLvl > 0 ? bonus[spellLvl] : 0);
  });
}

/**
 * Formats daily spell slots in DMG Chapter 4 notation (e.g. "6/8/6/6/5/5/3" where Cleric includes +1 domain slot per unlocked level >= 1).
 */
export function oracleDmgSpellsPerDayString(
  casterClass: 'Cleric' | 'Wizard',
  classLevel: number,
  totalAbilityScore: number
): string {
  const reg = oracleRegularSlotsPerDay(casterClass, classLevel, totalAbilityScore);
  const unlocked: number[] = [];
  for (let lvl = 0; lvl <= 9; lvl++) {
    if (reg[lvl] <= 0) break;
    const withDomain = casterClass === 'Cleric' && lvl >= 1 ? reg[lvl] + 1 : reg[lvl];
    unlocked.push(withDomain);
  }
  return unlocked.join('/');
}

/** PHB p. 177: Spell Save DC = 10 + spell level + ability modifier (+ optional Spell Focus) */
export function oracleSpellSaveDc(spellLevel: number, totalAbilityScore: number, extraDc = 0): number {
  return 10 + spellLevel + oracleAbilityMod(totalAbilityScore) + extraDc;
}

/**
 * PHB pp. 58, 62 & 259: Strictly non-retroactive cumulative skill points from Level 1..N.
 * Enhancement bonuses (e.g. Headband of Intellect) NEVER grant skill points; permanent Int
 * increases at Lv 4/8/12/16/20 apply only to that level and subsequent levels.
 */
export function oracleCumulativeSkillPoints(
  classSkillPointsPerLevel: number,
  permanentIntAtEachLevel: readonly number[],
  isHuman: boolean
): number {
  const humanBonus = isHuman ? 1 : 0;
  let total = 0;
  for (let i = 0; i < permanentIntAtEachLevel.length; i++) {
    const intMod = oracleAbilityMod(permanentIntAtEachLevel[i]);
    const perLvl = Math.max(1, classSkillPointsPerLevel + intMod) + humanBonus;
    total += i === 0 ? perLvl * 4 : perLvl;
  }
  return total;
}

/** PHB Table 3-15 (p. 50): Rogue Sneak Attack dice = ceil(level / 2) */
export function oracleRogueSneakAttackDice(rogueLevel: number): number {
  return rogueLevel <= 0 ? 0 : Math.ceil(rogueLevel / 2);
}

/** PHB Table 3-2: Standard character feats (1, 3, 6, 9, 12, 15, 18) + optional Human + class bonus feats */
export function oracleTotalFeatCount(
  level: number,
  isHuman: boolean,
  classBonusFeatLevels: readonly number[] = []
): number {
  const standardFeats = 1 + Math.floor(level / 3);
  const humanFeat = isHuman ? 1 : 0;
  const classBonus = classBonusFeatLevels.filter(l => l <= level).length;
  return standardFeats + humanFeat + classBonus;
}
