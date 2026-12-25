import { ClassesData } from '../classes_data/classes_general_data';
import { ICharacter } from './icharacter';
import { AbilityName, AbilityNames } from './properties/abilities/ability_types';
import { FeatEffects } from './properties/feats/feats_effects';
import { SkillsAbilities } from './properties/skills';

export interface LevelUpSpellChoice {
  level: number;
  name: string;
}

export interface LevelUpChoices {
  className: string;
  hpRoll: number;
  abilityIncrease?: AbilityName | null;
  skillIncreases?: Record<string, number>;
  feats?: string[];
  specialAbilities?: string[];
  spellsKnown?: LevelUpSpellChoice[];
  maneuvers?: string[];
  notes?: string;
  skipXpCheck?: boolean;
}

export interface ResolvedSkillEdit {
  name: string;
  ability: AbilityName | 'None';
  deltaRanks: number;
  newRanks: number;
}

/**
 * Persistence payload emitted by the Level-Up Engine and consumed atomically by
 * both `line_mutations.ts` (RTDB / LocalAdapter) and `ApplyLevelUpInGDoc`.
 */
export interface ApplyLevelUpPayload {
  className: string;
  newClassLevel: number;
  newTotalLevel: number;
  hpGain: number;
  newCurrentHp: number;
  newMaxHp: number;
  abilityIncrease?: {
    ability: AbilityName;
    previousScore: number;
    newScore: number;
  };
  skillEdits: ResolvedSkillEdit[];
  feats: string[];
  specialAbilities: string[];
  spellsKnown: LevelUpSpellChoice[];
  maneuvers: string[];
  advancementLogLine: string;
}

export interface LevelUpClassOption {
  name: string;
  currentLevel: number;
  nextLevel: number;
  hd: string;
  hitDieSides: number;
  skillPointsPerLevel: number;
  classSkills: string[];
  bonusFeatLevels: number[];
}

export interface LevelUpExistingSkill {
  name: string;
  ability: AbilityName | 'None';
  ranks: number;
}

export interface LevelUpOptionsRep {
  docId: string;
  characterName: string;
  race: string;
  currentLevel: number;
  newLevel: number;
  canLevelUpByXp: boolean;
  hasAdvancementSection: boolean;
  gainsAbilityIncrease: boolean;
  gainsStandardFeat: boolean;
  isHuman: boolean;
  hasNymphsKiss: boolean;
  currentHp: { current: number; max: number };
  baseAbilities: Record<AbilityName, number>;
  rolzRoomId?: string;
  currentClasses: LevelUpClassOption[];
  allClasses: LevelUpClassOption[];
  existingSkills: LevelUpExistingSkill[];
  allSkillNames: string[];
  knownFeats: string[];
}

export interface ResolvedLevelUpPlan {
  newTotalLevel: number;
  className: string;
  newClassLevel: number;
  hitDieSides: number;
  hpRoll: number;
  effectiveConMod: number;
  levelHpGain: number;
  retroactiveConHp: number;
  totalHpGain: number;
  skillPointsBudget: number;
  skillPointsSpent: number;
  advancementLogLine: string;
}

export function parseHitDieSides(hd?: string | null): number {
  if (!hd) return 8;
  const m = String(hd).match(/d(\d+)/i);
  if (!m) return 8;
  const sides = parseInt(m[1], 10);
  return Number.isFinite(sides) && sides >= 4 ? sides : 8;
}

export function getAbilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/**
 * Checks whether a concrete skill name (e.g. "Knowledge (Religion)", "Perform (voice)")
 * is a class skill given a class's skill list (which may contain "Knowledge (all)", "Perform", etc.).
 */
export function isSkillClassSkillForClass(skillName: string, classSkills: readonly string[]): boolean {
  const normSkill = skillName.trim().toLowerCase();
  const baseCategory = normSkill.replace(/\s*\([^)]*\)\s*$/, '').trim();

  for (const entry of classSkills) {
    const normEntry = entry.trim().toLowerCase();
    if (normEntry === normSkill) return true;
    if (normEntry === baseCategory) return true;
    if (normEntry === `${baseCategory} (all)` || normEntry === `${baseCategory} (all skills, taken individually)`) {
      return true;
    }
  }
  return false;
}

export function resolveSkillAbility(skillName: string): AbilityName | 'None' {
  const trimmed = skillName.trim();
  if (SkillsAbilities[trimmed]) {
    return SkillsAbilities[trimmed];
  }
  const lower = trimmed.toLowerCase();
  for (const [key, ab] of Object.entries(SkillsAbilities)) {
    if (key.toLowerCase() === lower) {
      return ab;
    }
  }
  const base = trimmed.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  if (base === 'knowledge') return 'Int';
  if (base === 'craft') return 'Int';
  if (base === 'perform') return 'Cha';
  if (base === 'profession') return 'Wis';
  return 'Int';
}

export function buildLevelUpOptions(character: ICharacter): LevelUpOptionsRep {
  const currentLevel = Math.max(1, Math.floor(character.HD || character.classes.reduce((s, c) => s + c.level, 0) || 1));
  const newLevel = currentLevel + 1;

  const existingLevelMap = new Map<string, number>();
  for (const c of character.classes || []) {
    existingLevelMap.set(c.name.toLowerCase(), c.level);
  }

  const toClassOption = (name: string): LevelUpClassOption => {
    const cd = ClassesData.get(name);
    const curLvl = existingLevelMap.get(name.toLowerCase()) || 0;
    const hd = cd?.HD || '1d8';
    return {
      name: cd?.name || name,
      currentLevel: curLvl,
      nextLevel: curLvl + 1,
      hd,
      hitDieSides: parseHitDieSides(hd),
      skillPointsPerLevel: cd?.skillPointsPerLevel ?? 2,
      classSkills: cd?.skills ? [...cd.skills] : [],
      bonusFeatLevels: cd?.bonusFeatLevels ? [...cd.bonusFeatLevels] : []
    };
  };

  const currentClasses = (character.classes || []).map(c => toClassOption(c.name));
  const allClassNames = Array.from(ClassesData.keys()).sort((a, b) => a.localeCompare(b));
  const allClasses = allClassNames.map(toClassOption);

  const baseAbilities = {} as Record<AbilityName, number>;
  for (const ab of AbilityNames) {
    baseAbilities[ab] = character.abilities?.[ab]?.score ?? 10;
  }

  const existingSkills: LevelUpExistingSkill[] = (character.skills || []).map(s => ({
    name: s.name,
    ability: resolveSkillAbility(s.name),
    ranks: s.score
  }));

  const isHuman = (character.race || '').trim().toLowerCase() === 'human';
  const hasNymphsKiss = character.HasFeat('Nymph\'s Kiss') || character.HasFeat('Nymph’s Kiss');

  return {
    docId: character.docId,
    characterName: character.name,
    race: character.race,
    currentLevel,
    newLevel,
    canLevelUpByXp: Boolean(character.advancement?.canLevelUp),
    hasAdvancementSection: character.advancement !== null,
    gainsAbilityIncrease: newLevel % 4 === 0,
    gainsStandardFeat: newLevel % 3 === 0,
    isHuman,
    hasNymphsKiss,
    currentHp: { current: character.hp.current, max: character.hp.max },
    baseAbilities,
    rolzRoomId: character.rolzRoomId,
    currentClasses,
    allClasses,
    existingSkills,
    allSkillNames: Object.keys(SkillsAbilities).sort((a, b) => a.localeCompare(b)),
    knownFeats: Object.keys(FeatEffects).sort((a, b) => a.localeCompare(b))
  };
}

function formatSigned(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}

/**
 * Formats a comprehensive, human-readable `Level N:` milestone entry for the `Advancement:` section
 * documenting every decision made during the level-up.
 */
export function formatLevelUpLogLine(params: {
  newTotalLevel: number;
  className: string;
  newClassLevel: number;
  totalHpGain: number;
  hpRoll: number;
  effectiveConMod: number;
  retroactiveConHp: number;
  prevMaxHp: number;
  newMaxHp: number;
  abilityIncrease?: { ability: AbilityName; previousScore: number; newScore: number };
  skillEdits: ResolvedSkillEdit[];
  feats: string[];
  specialAbilities: string[];
  spellsKnown: LevelUpSpellChoice[];
  maneuvers: string[];
  notes?: string;
}): string {
  const parts: string[] = [];
  parts.push(`${params.className} ${params.newClassLevel}`);

  const retroNote = params.retroactiveConHp > 0 ? `, retro Con +${params.retroactiveConHp}` : '';
  parts.push(
    `HP +${params.totalHpGain} (roll ${params.hpRoll} + Con ${formatSigned(params.effectiveConMod)}${retroNote}; ${params.prevMaxHp}->${params.newMaxHp})`
  );

  if (params.abilityIncrease) {
    const { ability, previousScore, newScore } = params.abilityIncrease;
    parts.push(`Ability: +1 ${ability} (${previousScore}->${newScore})`);
  }

  if (params.feats.length > 0) {
    const label = params.feats.length === 1 ? 'Feat' : 'Feats';
    parts.push(`${label}: ${params.feats.join(', ')}`);
  }

  if (params.skillEdits.length > 0) {
    const skillStr = params.skillEdits
      .map(s => `${s.name} +${s.deltaRanks}`)
      .join(', ');
    parts.push(`Skills: ${skillStr}`);
  }

  if (params.spellsKnown.length > 0) {
    const spellsStr = params.spellsKnown
      .map(sp => `${sp.name} (Lv ${sp.level})`)
      .join(', ');
    parts.push(`Spells: ${spellsStr}`);
  }

  if (params.maneuvers.length > 0) {
    parts.push(`Maneuvers: ${params.maneuvers.join(', ')}`);
  }

  if (params.specialAbilities.length > 0) {
    parts.push(`Features: ${params.specialAbilities.join(', ')}`);
  }

  const cleanNotes = (params.notes || '').trim();
  if (cleanNotes) {
    parts.push(`Notes: ${cleanNotes}`);
  }

  return `Level ${params.newTotalLevel}: ${parts.join(' | ')}`;
}

/**
 * Validates all D&D 3.5 level-up decisions and computes the exact atomic persistence payload.
 */
export function resolveAndValidateLevelUp(
  character: ICharacter,
  choices: LevelUpChoices
): { ok: true; plan: ResolvedLevelUpPlan; op: ApplyLevelUpPayload } | { ok: false; error: string } {
  const classNameInput = (choices.className || '').trim();
  if (!classNameInput) {
    return { ok: false, error: 'Please choose a class to advance.' };
  }

  if (!choices.skipXpCheck && character.advancement && !character.advancement.canLevelUp) {
    return {
      ok: false,
      error: `Not enough XP to level up (${character.advancement.xp} / ${character.advancement.nextLevelXp} XP).`
    };
  }

  const classData = ClassesData.get(classNameInput);
  const canonicalClassName = classData?.name || classNameInput;

  const currentTotalLevel = Math.max(
    1,
    Math.floor(character.HD || character.classes.reduce((s, c) => s + c.level, 0) || 1)
  );
  const newTotalLevel = currentTotalLevel + 1;

  const existingClass = (character.classes || []).find(
    c => c.name.toLowerCase() === canonicalClassName.toLowerCase()
  );
  const newClassLevel = (existingClass?.level || 0) + 1;

  const hitDieSides = parseHitDieSides(classData?.HD);
  const hpRoll = Math.trunc(Number(choices.hpRoll));
  if (!Number.isFinite(hpRoll) || hpRoll < 1 || hpRoll > hitDieSides) {
    return {
      ok: false,
      error: `HP roll must be an integer between 1 and ${hitDieSides} (for ${classData?.HD || '1d8'}).`
    };
  }

  // Ability Score Increase (every 4th character level: 4, 8, 12, 16, 20)
  const gainsAbilityIncrease = newTotalLevel % 4 === 0;
  let abilityIncrease: { ability: AbilityName; previousScore: number; newScore: number } | undefined;
  if (gainsAbilityIncrease) {
    if (!choices.abilityIncrease || !(AbilityNames as readonly string[]).includes(choices.abilityIncrease)) {
      return {
        ok: false,
        error: `Level ${newTotalLevel} grants a +1 Ability Score increase; please select an ability.`
      };
    }
    const prevScore = character.abilities?.[choices.abilityIncrease]?.score ?? 10;
    abilityIncrease = {
      ability: choices.abilityIncrease,
      previousScore: prevScore,
      newScore: prevScore + 1
    };
  } else if (choices.abilityIncrease) {
    return {
      ok: false,
      error: `Ability Score increases are granted every 4th character level (4, 8, 12, 16, 20), not at Level ${newTotalLevel}.`
    };
  }

  // Hit Points (PHB p. 58: min +1 per level; +Con applies retroactively to all prior HD)
  const baseConScore = character.abilities?.Con?.score ?? 10;
  const baseConMod = getAbilityModifier(baseConScore);
  const effectiveConScore = abilityIncrease?.ability === 'Con' ? baseConScore + 1 : baseConScore;
  const effectiveConMod = getAbilityModifier(effectiveConScore);
  const levelHpGain = Math.max(1, hpRoll + effectiveConMod);
  const retroactiveConHp = Math.max(0, (effectiveConMod - baseConMod) * currentTotalLevel);
  const totalHpGain = levelHpGain + retroactiveConHp;

  // Note: character.hp.max may include temporary Con buff delta; recover permanent base max for log clarity
  const prevMaxHp = character.hp.max;
  const newMaxHp = prevMaxHp + totalHpGain;
  const newCurrentHp = character.hp.current + totalHpGain;

  // Skill Points (PHB pp. 58, 62: +Int applies to this level only, not retroactively)
  const baseIntScore = character.abilities?.Int?.score ?? 10;
  const effectiveIntScore = abilityIncrease?.ability === 'Int' ? baseIntScore + 1 : baseIntScore;
  const effectiveIntMod = getAbilityModifier(effectiveIntScore);
  const classSkillPoints = classData?.skillPointsPerLevel ?? 2;
  const isHuman = (character.race || '').trim().toLowerCase() === 'human';
  const hasNymphsKiss = character.HasFeat('Nymph\'s Kiss') || character.HasFeat('Nymph’s Kiss');
  const skillPointsBudget =
    Math.max(1, classSkillPoints + effectiveIntMod) +
    (isHuman ? 1 : 0) +
    (hasNymphsKiss ? 1 : 0);

  const chosenClassSkills = classData?.skills || [];
  const allCharacterClassSkills: string[] = [...chosenClassSkills];
  for (const c of character.classes || []) {
    const cd = ClassesData.get(c.name);
    if (cd?.skills) {
      allCharacterClassSkills.push(...cd.skills);
    }
  }

  const existingSkillRanks = new Map<string, { name: string; ranks: number }>();
  for (const s of character.skills || []) {
    existingSkillRanks.set(s.name.toLowerCase(), { name: s.name, ranks: s.score });
  }

  const skillEdits: ResolvedSkillEdit[] = [];
  let skillPointsSpent = 0;

  for (const [rawName, rawDelta] of Object.entries(choices.skillIncreases || {})) {
    const delta = Number(rawDelta);
    if (!Number.isFinite(delta) || delta === 0) continue;
    if (delta < 0) {
      return { ok: false, error: `Skill rank increase for '${rawName}' cannot be negative.` };
    }

    const existing = existingSkillRanks.get(rawName.trim().toLowerCase());
    const skillName = existing?.name || rawName.trim();
    const prevRanks = existing?.ranks || 0;
    const newRanks = prevRanks + delta;

    const isClassForChosen = isSkillClassSkillForClass(skillName, chosenClassSkills);
    const isClassForAny = isSkillClassSkillForClass(skillName, allCharacterClassSkills);
    const costPerRank = isClassForChosen ? 1 : 2;
    const maxRanks = isClassForAny ? newTotalLevel + 3 : (newTotalLevel + 3) / 2;

    // Validate integer ranks for class skills and 0.5-step increments for cross-class skills
    const doubleDelta = Math.round(delta * 2);
    if (Math.abs(delta * 2 - doubleDelta) > 1e-6) {
      return { ok: false, error: `Invalid rank increment ${delta} for '${skillName}'.` };
    }
    if (isClassForChosen && !Number.isInteger(delta)) {
      return { ok: false, error: `Class skill '${skillName}' must be increased in whole ranks.` };
    }

    if (newRanks > maxRanks + 1e-6) {
      return {
        ok: false,
        error: `'${skillName}' cannot exceed max ranks of ${maxRanks} at Level ${newTotalLevel} (attempted ${newRanks}).`
      };
    }

    skillPointsSpent += delta * costPerRank;
    skillEdits.push({
      name: skillName,
      ability: resolveSkillAbility(skillName),
      deltaRanks: delta,
      newRanks
    });
  }

  if (skillPointsSpent > skillPointsBudget + 1e-6) {
    return {
      ok: false,
      error: `Spent ${skillPointsSpent} skill points, exceeding the Level ${newTotalLevel} budget of ${skillPointsBudget}.`
    };
  }

  const cleanList = (arr?: string[]) =>
    (arr || []).map(s => s.trim()).filter(Boolean);

  const feats = cleanList(choices.feats);
  const specialAbilities = cleanList(choices.specialAbilities);
  const maneuvers = cleanList(choices.maneuvers);
  const spellsKnown = (choices.spellsKnown || [])
    .filter(sp => sp && typeof sp.name === 'string' && sp.name.trim() !== '' && Number.isFinite(Number(sp.level)))
    .map(sp => ({ level: Math.max(0, Math.trunc(Number(sp.level))), name: sp.name.trim() }));

  const advancementLogLine = formatLevelUpLogLine({
    newTotalLevel,
    className: canonicalClassName,
    newClassLevel,
    totalHpGain,
    hpRoll,
    effectiveConMod,
    retroactiveConHp,
    prevMaxHp,
    newMaxHp,
    abilityIncrease,
    skillEdits,
    feats,
    specialAbilities,
    spellsKnown,
    maneuvers,
    notes: choices.notes
  });

  const op: ApplyLevelUpPayload = {
    className: canonicalClassName,
    newClassLevel,
    newTotalLevel,
    hpGain: totalHpGain,
    newCurrentHp,
    newMaxHp,
    ...(abilityIncrease ? { abilityIncrease } : {}),
    skillEdits,
    feats,
    specialAbilities,
    spellsKnown,
    maneuvers,
    advancementLogLine
  };

  const plan: ResolvedLevelUpPlan = {
    newTotalLevel,
    className: canonicalClassName,
    newClassLevel,
    hitDieSides,
    hpRoll,
    effectiveConMod,
    levelHpGain,
    retroactiveConHp,
    totalHpGain,
    skillPointsBudget,
    skillPointsSpent,
    advancementLogLine
  };

  return { ok: true, plan, op };
}
