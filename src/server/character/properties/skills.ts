import { GetFirstNumberFromALine } from '../parser_utils';
import { ModifiableProperty } from '../property';
import { AbilityName, AbilityNames, AbilitiesMap } from './abilities/ability_types';
import type { Ability } from './abilities/ability';

export const SkillsAbilities: Record<string, AbilityName | 'None'> = {
  'Appraise': 'Int',
  'Balance': 'Dex',
  'Bluff': 'Cha',
  'Climb': 'Str',
  'Concentration': 'Con',
  'Craft': 'Int',
  'Decipher Script': 'Int',
  'Diplomacy': 'Cha',
  'Disable Device': 'Int',
  'Disguise': 'Cha',
  'Escape Artist': 'Dex',
  'Forgery': 'Int',
  'Gather Information': 'Cha',
  'Handle Animal': 'Cha',
  'Heal': 'Wis',
  'Hide': 'Dex',
  'Intimidate': 'Cha',
  'Jump': 'Str',
  'Knowledge (arcana)': 'Int',
  'Knowledge (architecture and engineering)': 'Int',
  'Knowledge (dungeoneering)': 'Int',
  'Knowledge (geography)': 'Int',
  'Knowledge (history)': 'Int',
  'Knowledge (local)': 'Int',
  'Knowledge (nature)': 'Int',
  'Knowledge (nobility and royalty)': 'Int',
  'Knowledge (religion)': 'Int',
  'Knowledge (the planes)': 'Int',
  'Listen': 'Wis',
  'Martial Lore': 'Int',
  'Move Silently': 'Dex',
  'Open Lock': 'Dex',
  'Perform': 'Cha',
  'Profession': 'Wis',
  'Ride': 'Dex',
  'Search': 'Int',
  'Sense Motive': 'Wis',
  'Sleight of Hand': 'Dex',
  'Speak Language': 'None',
  'Spellcraft': 'Int',
  'Spot': 'Wis',
  'Survival': 'Wis',
  'Swim': 'Str',
  'Tumble': 'Dex',
  'Use Magic Device': 'Cha',
  'Use Rope': 'Dex',
  'Bardic Knowledge': 'Int'
} as const;

const NonRegularSkills = new Set([
  'Speak Language',
  'Bardic Knowledge',
  'Martial Lore',
  'Craft',
  'Perform',
  'Profession'
]);

export const RegularSkills: string[] = Object.keys(SkillsAbilities).filter(
  skillName => !NonRegularSkills.has(skillName)
);

const TrainedOnlyExact = new Set([
  'decipher script',
  'disable device',
  'handle animal',
  'open lock',
  'sleight of hand',
  'speak language',
  'spellcraft',
  'tumble',
  'use magic device',
  'martial lore',
  'bardic knowledge'
]);

export function isSkillTrainedOnly(skillName: string): boolean {
  const normalized = skillName.trim().toLowerCase();
  return (
    TrainedOnlyExact.has(normalized) ||
    normalized === 'knowledge' ||
    normalized.startsWith('knowledge (') ||
    normalized === 'profession' ||
    normalized.startsWith('profession (')
  );
}

export const SkillsSynergyReversed: Record<string, string[]> = {
  'Bardic Knowledge': ['Knowledge (history)'],
  'Appraise': ['Craft'],
  'Balance': ['Tumble'],
  'Climb': ['Use Rope'],
  'Diplomacy': [
    'Bluff',
    'Knowledge (nobility and royalty)',
    'Sense Motive'
  ],
  'Disguise': ['Bluff'],
  'Escape Artist': ['Use Rope'],
  'Gather Information': ['Knowledge (local)'],
  'Intimidate': ['Bluff'],
  'Jump': ['Tumble'],
  'Knowledge (nature)': ['Survival'],
  'Ride': ['Handle Animal'],
  'Search': ['Knowledge (architecture and engineering)'],
  'Sleight of Hand': ['Bluff'],
  'Spellcraft': [
    'Knowledge (arcana)',
    'Use Magic Device'
  ],
  'Survival': [
    'Knowledge (dungeoneering)',
    'Knowledge (geography)',
    'Knowledge (nature)',
    'Knowledge (the planes)',
    'Search'
  ],
  'Tumble': ['Jump'],
  'Use Magic Device': [
    'Decipher Script',
    'Spellcraft'
  ],
  'Use Rope': ['Escape Artist']
} as const;

export class Skill extends ModifiableProperty {
  public name: string;
  public ability: Ability;
  public synergySkills: Skill[];
  public acp?: ModifiableProperty;

  constructor(name: string, rank: number, ability: Ability, acp?: ModifiableProperty) {
    super(rank, name, true);
    this.name = name;
    this.ability = ability;
    this.synergySkills = [];
    this.acp = acp;
  }

  public get bonus(): number {
    let val = this.ability.modifier + this.currentScore + this.synergySkills.reduce((acc, skill) => acc + (skill.score >= 5 ? 2 : 0), 0);
    if (this.acp && (this.ability.name === 'Str' || this.ability.name === 'Dex')) {
      const penalty = this.acp.currentScore;
      if (penalty < 0) {
        val += (this.name === 'Swim') ? 2 * penalty : penalty;
      }
    }
    return val;
  }

  public override get string(): string {
    const activeSynergySkills = this.synergySkills.filter(s => s.score >= 5);
    const synergySkillsString = activeSynergySkills.length > 0 ? `${activeSynergySkills.map(s => `+2 ${s.name} synergy`).join(', ')}` : '';
    return `${this.bonus}: ${this.score} rank + ${this.ability.ModifierString} ${synergySkillsString} ${this.EffectsString}`;
  }

  public override get state(): any {
    const parentState = super.state;
    const sign = this.bonus >= 0 ? '+' : '';
    return {
      ...parentState,
      bonus: this.bonus,
      trainedOnly: isSkillTrainedOnly(this.name),
      rolzRollMessage: `#d20${sign}${this.bonus} #${this.name} Check`
    };
  }
}

export function wireSkillSynergies(skills: Skill[]): void {
  skills.forEach(skill => {
    const synergyKey = Object.keys(SkillsSynergyReversed).find(
      k => k.toLowerCase() === skill.name.toLowerCase()
    );
    const synergySkillsNames = synergyKey ? SkillsSynergyReversed[synergyKey] : undefined;
    if (synergySkillsNames) {
      synergySkillsNames.forEach(synergySkillName => {
        const synergySkill = skills.find(s => s.name.toLowerCase() === synergySkillName.toLowerCase());
        if (synergySkill && !skill.synergySkills.some(s => s.name.toLowerCase() === synergySkill.name.toLowerCase())) {
          skill.synergySkills.push(synergySkill);
        }
      });
    }
  });
}

export function ParseSkillsInto(
  skillsLines: string[] | undefined,
  skills: Skill[],
  abilities: AbilitiesMap,
  acp?: ModifiableProperty
): Skill[] {
  const seenPreSeeded = new Set<Skill>();

  (skillsLines || []).forEach(line => {
    const basicSkillname = GetSkillNameFromLine(line);
    if (!basicSkillname) return;

    const skillAbilityName =
      AbilityNames.find(abilityName => line.includes('(' + abilityName)) ||
      AbilityNames.find(abilityName => line.substring(basicSkillname.length).includes(abilityName));
    if (!skillAbilityName) return;

    const parenIdx = line.lastIndexOf('(' + skillAbilityName);
    const name = (parenIdx !== -1
      ? line.substring(0, parenIdx)
      : line.substring(0, line.lastIndexOf(skillAbilityName))
    ).trim();

    const rank = GetFirstNumberFromALine(line) || 0;

    const existingSkill = skills.find(s => s.name.toLowerCase() === name.toLowerCase());
    if (existingSkill) {
      existingSkill.name = name;
      if (!seenPreSeeded.has(existingSkill)) {
        seenPreSeeded.add(existingSkill);
        existingSkill.setBaseScore(rank);
      } else {
        existingSkill.applyPermanentEffect(rank);
      }
    } else {
      const thisSkillRelatedAbilityName = SkillsAbilities[basicSkillname];
      const ability = abilities[thisSkillRelatedAbilityName];
      if (ability) {
        const created = new Skill(name, rank, ability, acp);
        seenPreSeeded.add(created);
        skills.push(created);
      }
    }
  });

  RegularSkills.forEach(skillName => {
    const exists = skills.some(s => s.name.toLowerCase() === skillName.toLowerCase());
    if (!exists) {
      const abilityName = SkillsAbilities[skillName];
      const ability = abilities[abilityName];
      if (ability) {
        skills.push(new Skill(skillName, 0, ability, acp));
      }
    }
  });

  wireSkillSynergies(skills);
  return skills;
}

/**
 * Parses skills from the character document.
 * @param skillsLines Lines containing skills information.
 * @param abilities Map of character abilities.
 * @returns Array of Skill objects.
 */
export function ParseSkills(skillsLines: string[], abilities: AbilitiesMap, acp?: ModifiableProperty): Skill[] {
  return ParseSkillsInto(skillsLines, [], abilities, acp);
}

/**
 * Gets skill name from a line.
 * @param line - The input line.
 * @returns The skill name or null.
 */
export function GetSkillNameFromLine(line: string): string | null {
  let skillName: string | null = null;
  for (const key of Object.keys(SkillsAbilities)) {
    if (line.toLowerCase().startsWith(key.toLowerCase())) {
      skillName = key;
      break;
    }
  }
  return skillName;
}
