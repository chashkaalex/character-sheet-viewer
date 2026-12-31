import { EffectData, EffectFactory, MutatingEffectData, StaticPropertyEffect } from '../../state/effects';
import { ICharacter } from '../../icharacter';
import { Armor } from '../../gear/items/items';
import { AbilityBasedProperty } from '../abilities/ability';
import { ARMOR_CLASS_HOOKS } from '../armorClass';
import { SkillsAbilities } from '../skills';
import { TouchAttackBonus } from '../../property';
import { WEAPON_HOOKS, UNARMED_HOOKS } from '../../gear/weapons/weapons';
import { TWF_HOOKS } from '../../gear/weapons/twf';
import { FULL_ATTACK_HOOKS } from '../../gear/weapons/full_attack';
import { registerActions } from '../../actions/actions_effects';
import { LIFECYCLE_HOOKS } from '../../state/state';
import { METAMAGIC_DEFINITIONS, SPELLCASTING_HOOKS } from '../../spells';

export const StatusRelatedValue = (character: ICharacter, statusName: string, value: number): number => {
  return character.HasStatus(statusName) ? value : 0;
};

export const GetShieldBonus = (character: ICharacter): number => {
  if (!character.ac) return 0;
  const shieldEffects = character.ac.activeEffects.filter(e =>
    e.modifierType === 'Shield' ||
    e.touchCategory === 'Shield' ||
    e.status.startsWith('Shield Specialization')
  );
  return shieldEffects.reduce((sum, e) => sum + e.value, 0);
};

export const GetArmorBonus = (character: ICharacter): number => {
  if (!character.ac) return 0;
  const armorEffects = character.ac.activeEffects.filter(e =>
    e.modifierType === 'Armor' ||
    e.touchCategory === 'Armor' ||
    e.status.startsWith('Heavy Armor Optimization') ||
    e.status.startsWith('Greater Heavy Armor Optimization')
  );
  return armorEffects.reduce((sum, e) => sum + e.value, 0);
};

export const HasHeavyArmorEquipped = (character: ICharacter): boolean => {
  if (!character.battleGear) return false;
  return character.battleGear.some(
    (item): item is Armor => item instanceof Armor && item.armorType === 'Heavy' && item.isEquipped
  );
};

/**
 * @type {Object.<string, EffectData[]>}
 */
export const FeatEffects: Record<string, EffectData[]> = {
  'Absolute Steel (Stance)': [
    {
      status: 'Absolute Steel (Stance)',
      description: 'While you are in this stance, you gain a +10-foot enhancement bonus to your speed. If you move at least 10 feet during your turn, you gain a +2 dodge bonus to AC until the beginning of your next turn.',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Absolute Steel Stance')) {
          character.actions.push('Absolute Steel Stance');
        }
      }
    }
  ],
  'Acrobatic': [
    { status: 'Acrobatic', property: 'Jump', modifierType: 'Generic', value: 2 },
    { status: 'Acrobatic', property: 'Tumble', modifierType: 'Generic', value: 2 }
  ],
  'Agile': [
    { status: 'Agile', property: 'Balance', modifierType: 'Generic', value: 2 },
    { status: 'Agile', property: 'Escape Artist', modifierType: 'Generic', value: 2 }
  ],
  'Alertness': [
    { status: 'Alertness', property: 'Listen', modifierType: 'Generic', value: 2 },
    { status: 'Alertness', property: 'Spot', modifierType: 'Generic', value: 2 }
  ],
  'Animal Affinity': [
    { status: 'Animal Affinity', property: 'Handle Animal', modifierType: 'Generic', value: 2 },
    { status: 'Animal Affinity', property: 'Ride', modifierType: 'Generic', value: 2 }
  ],
  'Armor Proficiency (Light)': [
    { status: 'Armor Proficiency (Light)', description: 'Allows use of light armor without incurring nonproficiency penalties on attack rolls and all Strength-based and Dexterity-based ability and skill checks [1, 2].' }
  ],
  'Armor Proficiency (Medium)': [
    { status: 'Armor Proficiency (Medium)', description: 'Allows use of medium armor without incurring nonproficiency penalties on attack rolls and all Strength-based and Dexterity-based ability and skill checks [1, 2].' }
  ],
  'Armor Proficiency (Heavy)': [
    { status: 'Armor Proficiency (Heavy)', description: 'Allows use of heavy armor without incurring nonproficiency penalties on attack rolls and all Strength-based and Dexterity-based ability and skill checks [1, 2].' }
  ],
  'Heavy Armor Optimization': [
    {
      status: 'Heavy Armor Optimization',
      property: 'ac',
      modifierType: 'Generic',
      touchCategory: 'Armor',
      valueResolver: (character: ICharacter) => {
        const hasHeavyArmor = character.battleGear.some(item => item instanceof Armor && item.armorType === 'Heavy' && item.isEquipped);
        return hasHeavyArmor ? 1 : 0;
      }
    },
    {
      status: 'Heavy Armor Optimization',
      property: 'acp',
      modifierType: 'Generic',
      valueResolver: (character: ICharacter) => {
        const hasHeavyArmor = character.battleGear.some(item => item instanceof Armor && item.armorType === 'Heavy' && item.isEquipped);
        return hasHeavyArmor ? 1 : 0;
      }
    }
  ],
  'Athletic': [
    { status: 'Athletic', property: 'Climb', modifierType: 'Generic', value: 2 },
    { status: 'Athletic', property: 'Swim', modifierType: 'Generic', value: 2 }
  ],
  'Augment Summoning': [
    { status: 'Augment Summoning', description: 'Each creature you conjure with any summon spell gains a +4 enhancement bonus to Strength and Constitution for the duration of the spell.' }
  ],
  'Blind-Fight': [
    { status: 'Blind-Fight', description: 'Reroll miss chance for concealment [3].' }
  ],
  'Cleave': [
    { status: 'Cleave', description: 'When making a single attack with a melee weapon, you can make a second attack against a different opponent within your reach [3].' }
  ],
  'Great Cleave': [
    { status: 'Great Cleave', description: 'As Cleave, except that you have no limit to the number of times you can use it per round (PHB p. 94).' }
  ],
  'Combat Casting': [
    {
      status: 'Combat Casting',
      property: 'Concentration',
      modifierType: 'Generic',
      valueResolver: (character: ICharacter) => StatusRelatedValue(character, 'Casting Defensively', 4)
    }
  ],
  'Combat Expertise': [
    {
      status: 'Combat Expertise',
      description: 'As a standard or full attack action in melee, you can take a penalty of up to -5 on attack rolls and add the same number as a dodge bonus to Armor Class [4].',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Combat Expertise')) {
          character.actions.push('Combat Expertise');
        }
      }
    }
  ],
  'Combat Reflexes': [
    {
      status: 'Combat Reflexes',
      property: 'attacksOfOpportunity',
      modifierType: 'Generic',
      valueResolver: (character: ICharacter) => Math.max(0, character.abilities.Dex!.modifier)
    }
  ],
  'Deflective Armor': [
    {
      status: 'Deflective Armor',
      description: 'While you are psionically focused and wearing heavy armor, the AC bonus from your armor (including enhancement bonuses) applies against touch attacks as well as regular attacks.',
      callback: (character: ICharacter) => {
        character.hooks.acquire(ARMOR_CLASS_HOOKS).bookApplyArmorToTouch(() => HasHeavyArmorEquipped(character));
      }
    }
  ],
  'Deceitful': [
    { status: 'Deceitful', property: 'Disguise', modifierType: 'Generic', value: 2 },
    { status: 'Deceitful', property: 'Forgery', modifierType: 'Generic', value: 2 }
  ],
  'Deft Hands': [
    { status: 'Deft Hands', property: 'Sleight of Hand', modifierType: 'Generic', value: 2 },
    { status: 'Deft Hands', property: 'Use Rope', modifierType: 'Generic', value: 2 }
  ],
  'Diehard': [
    { status: 'Diehard', description: 'Remain conscious and act normally (except for charge or run) when reduced to between -1 and -9 hit points [8].' },
    {
      status: 'Diehard',
      callback: (character: ICharacter) => {
        character.hooks.acquire(LIFECYCLE_HOOKS).actNormallyWhenDying('Diehard');
      }
    }
  ],
  'Diligent': [
    { status: 'Diligent', property: 'Appraise', modifierType: 'Generic', value: 2 },
    { status: 'Diligent', property: 'Decipher Script', modifierType: 'Generic', value: 2 }
  ],
  'Dodge': [
    {
      status: 'Dodge',
      description: 'Designate an opponent and receive a +1 dodge bonus to Armor Class against attacks from that opponent.',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Dodge (+1 AC vs Target)')) {
          character.actions.push('Dodge (+1 AC vs Target)');
        }
      }
    } as MutatingEffectData
  ],
  'Dragon Hunter': [
    {
      status: 'Dragon Hunter',
      property: 'ac',
      modifierType: 'Dodge',
      valueResolver: (character: ICharacter) => StatusRelatedValue(character, 'Fighting Dragon', 2)
    }
  ],
  'Dragonhunter': [
    {
      status: 'Dragonhunter',
      property: 'ac',
      modifierType: 'Dodge',
      valueResolver: (character: ICharacter) => StatusRelatedValue(character, 'Fighting Dragon', 2)
    }
  ],
  'Dragonfoe': [
    {
      status: 'Dragonfoe',
      property: 'attackBonus',
      modifierType: 'Generic',
      valueResolver: (character: ICharacter) => StatusRelatedValue(character, 'Fighting Dragon', 2)
    },
    { status: 'Dragonfoe', description: '+2 bonus on caster level checks made to overcome a dragon\'s spell resistance.' },
    { status: 'Dragonfoe', description: 'Dragons take a —2 penalty on saving throws against your spells, spell-like abilities, and supernatural abilities.' }
  ],
  'Endurance': [
    { status: 'Endurance', description: '+4 bonus on Swim checks to resist nonlethal damage, Constitution checks to continue running/avoid starvation/thirst/hold breath, and Fortitude saves to avoid nonlethal damage from hot/cold environments or suffocation.' }
  ],
  'Eschew Materials': [
    { status: 'Eschew Materials', description: 'Cast spells without material components that have negligible cost [9, 10].' }
  ],
  'Exotic Weapon Proficiency': [
    {
      status: 'Exotic Weapon Proficiency',
      description: 'Removes the -4 nonproficiency penalty when using the selected exotic weapon [11]. This feat can be gained multiple times for different weapons [12].'
    }
  ],
  'Extra Granted Maneuver': [
    {
      status: 'Extra Granted Maneuver',
      description: 'You have one additional granted maneuver at the beginning of an encounter, and when you recover expended maneuvers.'
    }
  ],
  'Faith Unswerving': [
    {
      status: 'Faith Unswerving',
      description: 'When reduced to 0 or fewer hit points by a melee attack (and not killed outright), you can immediately make a single melee attack against the attacker before falling unconscious.'
    }
  ],
  'Devoted Bulwark': [
    {
      status: 'Devoted Bulwark',
      description: 'If an enemy deals damage to you with a melee attack, you gain a +1 morale bonus to your AC until the end of your next turn.',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Devoted Bulwark')) {
          character.actions.push('Devoted Bulwark');
        }
      }
    }
  ],
  'Luck of Heroes': [
    { status: 'Luck of Heroes', property: 'ac', modifierType: 'Luck', value: 1 },
    { status: 'Luck of Heroes', property: 'Fort', modifierType: 'Luck', value: 1 },
    { status: 'Luck of Heroes', property: 'Ref', modifierType: 'Luck', value: 1 },
    { status: 'Luck of Heroes', property: 'Will', modifierType: 'Luck', value: 1 }
  ],
  'Iron Guard\'s Glare (Stance)': [
    {
      status: 'Iron Guard\'s Glare (Stance)',
      description: 'While you are in this stance, any opponent that you threaten takes a -4 penalty on attack rolls against your allies.',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Iron Guard\'s Glare Stance')) {
          character.actions.push('Iron Guard\'s Glare Stance');
        }
      }
    }
  ],
  'Roots of the Mountain (Stance)': [
    {
      status: 'Roots of the Mountain (Stance)',
      description: 'While you are in this stance, you gain a +10 bonus on checks against bull rush, overrun, trip, and tumble, and gain DR 2/-.',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Roots of the Mountain Stance')) {
          character.actions.push('Roots of the Mountain Stance');
        }
      }
    }
  ],
  'Bolstering Voice (Stance)': [
    {
      status: 'Bolstering Voice (Stance)',
      description: 'While you are in this stance, you and allies within 60 ft. gain a +2 morale bonus on Will saves (+4 against fear effects).',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Bolstering Voice Stance')) {
          character.actions.push('Bolstering Voice Stance');
        }
      }
    }
  ],
  'Extra Turning': [
    {
      status: 'Extra Turning',
      description: 'You can use your ability to turn or rebuke creatures four more times per day [13]. This feat can be gained multiple times [14].'
    },
    { status: 'Extra Turning', property: 'extraTurningDailyUses', modifierType: 'Generic', value: 4 }
  ],
  'Far Shot': [
    {
      status: 'Far Shot',
      description: 'When you use a projectile weapon, such as a bow, its range increment increases by one-half (multiply by 1½). When you use a thrown weapon, its range increment is doubled.'
    }
  ],
  'Great Fortitude': [
    { status: 'Great Fortitude', property: 'Fort', modifierType: 'Generic', value: 2 }
  ],
  'Improved Bull Rush': [
    { status: 'Improved Bull Rush', property: 'Bull rush (Offense)', modifierType: 'Generic', value: 4 }
  ],
  'Improved Counterspell': [
    { status: 'Improved Counterspell', description: 'When counterspelling, you may use a spell of the same school that is one or more spell levels higher than the target spell [15].' }
  ],
  'Improved Critical': [
    {
      status: 'Improved Critical',
      description: 'Doubles the threat range of the selected weapon. This effect does not stack with other effects that expand the threat range [15, 16]. This feat can be gained multiple times for different weapons [16].',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const weaponParam = params?.[0];
        if (!weaponParam) return;
        character.hooks.acquire(WEAPON_HOOKS).bookImprovedCritical(
          weaponParam,
          `Improved Critical (${weaponParam})`
        );
      }
    } as MutatingEffectData
  ],
  'Improved Disarm': [
    { status: 'Improved Disarm', property: 'Disarm (Offense)', modifierType: 'Generic', value: 4 },
    { status: 'Improved Disarm', description: 'You do not provoke an attack of opportunity when you disarm an opponent [19].' }
  ],
  'Improved Feint': [
    { status: 'Improved Feint', description: 'You can make a Bluff check to feint in combat as a move action [20].' }
  ],
  'Improved Grapple': [
    { status: 'Improved Grapple', property: 'Grapple', modifierType: 'Generic', value: 4 },
    { status: 'Improved Grapple', description: 'You do not provoke an attack of opportunity when you initiate a grapple [20].' }
  ],
  'Improved Initiative': [
    { status: 'Improved Initiative', property: 'InitiativeBonus', modifierType: 'Generic', value: 4 }
  ],
  'Improved Overrun': [
    { status: 'Improved Overrun', property: 'Overrun (Offense)', modifierType: 'Generic', value: 4 },
    { status: 'Improved Overrun', description: 'The target may not choose to avoid you.' }
  ],
  'Improved Sunder': [
    { status: 'Improved Sunder', property: 'Sunder (Offense)', modifierType: 'Generic', value: 4 },
    { status: 'Improved Sunder', description: 'You do not provoke an attack of opportunity when you strike an opponent\'s weapon or shield.' }
  ],
  'Improved Turning': [
    { status: 'Improved Turning', description: 'Turn or rebuke creatures as if you were one level higher than you are in the class that grants you the ability.' }
  ],
  'Improved Unarmed Strike': [
    { status: 'Improved Unarmed Strike', description: 'Your unarmed strikes are considered armed, allowing you to deal lethal or nonlethal damage at your option, and do not provoke attacks of opportunity [9, 17, 18].' }
  ],
  'Improved Trip': [
    { status: 'Improved Trip', property: 'Trip (Offense)', modifierType: 'Generic', value: 4 },
    { status: 'Improved Trip', description: 'You do not provoke an attack of opportunity when you attempt to trip an opponent [19].' }
  ],
  'Whirlwind Attack': [
    { status: 'Whirlwind Attack', description: 'Make one melee attack against each opponent within your reach [19].' }
  ],
  'Deflect Arrows': [
    { status: 'Deflect Arrows', description: 'Once per round, when you would normally be hit with a ranged weapon, you may deflect it to take no damage (requires at least one free hand and not being flat-footed) [21].' }
  ],
  'Snatch Arrows': [
    { status: 'Snatch Arrows', description: 'When using Deflect Arrows, you may catch the weapon. Thrown weapons can be immediately thrown back or kept [22].' }
  ],
  'Stunning Fist': [
    {
      status: 'Stunning Fist',
      description: 'Forces a foe damaged by your unarmed attack to make a Fortitude saving throw (DC 10 + 1/2 your character level + your Wisdom modifier) or be stunned for 1 round. Usable once per day for every four levels you have attained (Monks have additional uses) [23].',
      callback: (character: ICharacter) => {
        if (character.abilities?.Wis && !character.HasPropertyInitialized('Stunning Fist')) {
          const baseDc = 10 + Math.floor((character.HD || 0) / 2);
          const sfProp = new AbilityBasedProperty('Stunning Fist', character.abilities.Wis, baseDc);
          if (!character.HasPropertyInitialized('Stunning Fist')) {
            character.registerProperty('Stunning Fist', sfProp);
          }
        }
        if (!character.actions.includes('Stunning Fist')) {
          character.actions.push('Stunning Fist');
        }
      }
    }
  ],
  'Investigator': [
    { status: 'Investigator', property: 'Gather Information', modifierType: 'Generic', value: 2 },
    { status: 'Investigator', property: 'Search', modifierType: 'Generic', value: 2 }
  ],
  'Iron Will': [
    { status: 'Iron Will', property: 'Will', modifierType: 'Generic', value: 2 }
  ],
  'Leadership': [
    { status: 'Leadership', description: 'Attract a cohort and followers [24, 25].' }
  ],
  'Lightning Reflexes': [
    { status: 'Lightning Reflexes', property: 'Ref', modifierType: 'Generic', value: 2 }
  ],
  'Lyric Spell': [
    {
      status: 'Lyric Spell',
      description: 'You can expend daily uses of your bardic music to cast any arcane spell that you know and can cast spontaneously. Casting a spell requires one use of your bardic music ability, plus one additional use per level of the spell.'
    }
  ],
  'Magical Aptitude': [
    { status: 'Magical Aptitude', property: 'Spellcraft', modifierType: 'Generic', value: 2 },
    { status: 'Magical Aptitude', property: 'Use Magic Device', modifierType: 'Generic', value: 2 }
  ],
  'Melodic Casting': [
    {
      status: 'Melodic Casting',
      description: 'Whenever a Concentration check would be required to cast a spell or use a spell-like ability (such as when you cast defensively or are distracted or injured while casting), you can make a Perform check instead. In addition, you can cast spells and activate magic items by command word or spell completion while using a bardic music ability. Bardic music abilities that require concentration still take a standard action to perform.'
    }
  ],
  'Manyshot': [
    {
      status: 'Manyshot',
      description: 'As a standard action, fire two arrows (BAB +6: -4), three arrows (BAB +11: -6), or four arrows (BAB +16: -8) at a single opponent within 30 feet using one attack roll.',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Manyshot')) {
          character.actions.push('Manyshot');
        }
      }
    } as MutatingEffectData
  ],
  'Martial Weapon Proficiency': [
    { status: 'Martial Weapon Proficiency', description: 'Removes the -4 nonproficiency penalty when using the selected martial weapon [26]. This feat can be gained multiple times for different weapons [27].' }
  ],
  'Mobility': [
    { status: 'Mobility', description: '+4 dodge bonus to Armor Class against attacks of opportunity provoked by moving out of or within a threatened area [6].' }
  ],
  'Mounted Combat': [
    { status: 'Mounted Combat', description: 'You can make a Ride check (as a reaction) to negate a hit on your mount if your Ride check result is greater than the opponent’s attack roll [6, 28].' }
  ],
  'Mounted Archery': [
    { status: 'Mounted Archery', description: 'Reduces the penalties for making ranged attacks while mounted by half [29].' }
  ],
  'Ride-By Attack': [
    { status: 'Ride-By Attack', description: 'Move before and after a mounted charge [29].' }
  ],
  'Spirited Charge': [
    { status: 'Spirited Charge', description: 'When mounted and using the charge action, you deal double damage with a melee weapon (or triple damage with a lance) [7].' }
  ],
  'Trample': [
    { status: 'Trample', description: 'Your mounted opponent cannot avoid your overrun attempt [29].' }
  ],
  'Natural Spell': [
    { status: 'Natural Spell', description: 'Cast spells while in wild shape [28, 29].' }
  ],
  'Negotiator': [
    { status: 'Negotiator', property: 'Diplomacy', modifierType: 'Generic', value: 2 },
    { status: 'Negotiator', property: 'Sense Motive', modifierType: 'Generic', value: 2 }
  ],
  'Nimble Fingers': [
    { status: 'Nimble Fingers', property: 'Disable Device', modifierType: 'Generic', value: 2 },
    { status: 'Nimble Fingers', property: 'Open Lock', modifierType: 'Generic', value: 2 }
  ],
  'Nymph\'s Kiss': [
    { status: 'Nymph\'s Kiss', property: 'Diplomacy', modifierType: 'Circumstance', value: 2 },
    { status: 'Nymph\'s Kiss', property: 'Intimidate', modifierType: 'Circumstance', value: 2 },
    { status: 'Nymph\'s Kiss', property: 'Gather Information', modifierType: 'Circumstance', value: 2 },
    { status: 'Nymph\'s Kiss', property: 'Bluff', modifierType: 'Circumstance', value: 2 },
    { status: 'Nymph\'s Kiss', property: 'Use Magic Device', modifierType: 'Circumstance', value: 2 },
    { status: 'Nymph\'s Kiss', property: 'Disguise', modifierType: 'Circumstance', value: 2 },
    { status: 'Nymph\'s Kiss', property: 'bonusSkillPointsPerLevel', modifierType: 'Generic', value: 1 }
  ],
  'Persuasive': [
    { status: 'Persuasive', property: 'Bluff', modifierType: 'Generic', value: 2 },
    { status: 'Persuasive', property: 'Intimidate', modifierType: 'Generic', value: 2 }
  ],
  'Point Blank Shot': [
    {
      status: 'Point Blank Shot',
      description: 'You get a +1 bonus on attack and damage rolls with ranged weapons at ranges of up to 30 feet.',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Point Blank Shot (< 30 ft.)')) {
          character.actions.push('Point Blank Shot (< 30 ft.)');
        }
      }
    } as MutatingEffectData
  ],
  'Power Attack': [
    {
      status: 'Power Attack',
      description: 'On your action, you may choose to subtract a number (up to your base attack bonus) from all melee attack rolls and add the same number to all melee damage rolls. If attacking with a two-handed weapon, or a one-handed weapon in two hands, add twice the number to damage. Cannot add bonus to damage with a light weapon (except unarmed/natural attacks) [30].',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Power Attack')) {
          character.actions.push('Power Attack');
        }
      }
    }
  ],
  'Precise Shot': [
    { status: 'Precise Shot', description: 'You can shoot or throw ranged weapons at an opponent engaged in melee without taking the standard -4 penalty on your attack roll [31].' }
  ],
  'Practiced Spellcaster': [
    {
      status: 'Practiced Spellcaster',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const casterClassName = params?.[0]?.trim() || null;
        character.hooks.acquire(SPELLCASTING_HOOKS).bookCasterLevelModifier({
          casterClassName,
          status: 'Practiced Spellcaster',
          modifierType: 'Competence',
          valueResolver: (casterData, char) => {
            const baseCasterLevel = casterData.level.score;
            return (baseCasterLevel + 4 >= char.HD) ? Math.max(0, char.HD - baseCasterLevel) : 4;
          },
          onUnresolvedWarning: (char) => {
            char.parseWarnings.push('Practiced Spellcaster: casterClassName not resolved');
          }
        });
      }
    } as MutatingEffectData
  ],
  'Quick Draw': [
    { status: 'Quick Draw', description: 'Draw a weapon as a free action. Draw a hidden weapon as a move action. Throw weapons at your full normal rate of attacks [31, 32].' }
  ],
  'Rapid Reload': [
    { status: 'Rapid Reload', description: 'Reload a crossbow more quickly [33].' }
  ],
  'Run': [
    { status: 'Run', description: 'When running, you move five times your normal speed (instead of four times for light/medium load or three times for heavy load) and gain a +4 bonus on Jump checks made after a running start [33, 34].' },
    { status: 'Run', property: 'runMultiplierBonus', modifierType: 'Generic', value: 1 },
    {
      status: 'Run',
      callback: (character: ICharacter) => {
        character.hooks.acquire(ARMOR_CLASS_HOOKS).bookRetainDexWhileRunning('Run');
      }
    }
  ],
  'Self-Sufficient': [
    { status: 'Self-Sufficient', property: 'Heal', modifierType: 'Generic', value: 2 },
    { status: 'Self-Sufficient', property: 'Survival', modifierType: 'Generic', value: 2 }
  ],
  'Shield Proficiency': [
    { status: 'Shield Proficiency', description: 'Allows use of bucklers, small shields, and large shields without incurring nonproficiency penalties on attack rolls and all Strength-based and Dexterity-based ability and skill checks [2, 35].' }
  ],
  'Spring Attack': [
    { status: 'Spring Attack', description: 'Move before and after a single melee attack [7].' }
  ],
  'Improved Shield Bash': [
    { status: 'Improved Shield Bash', description: 'Retain your shield\'s shield bonus to your AC when you perform a shield bash [36].' }
  ],
  'Improved Natural Attack': [
    { status: 'Improved Natural Attack', description: 'Your natural weapon deals more damage [48].' },
    {
      status: 'Improved Natural Attack',
      callback: (character: ICharacter) => {
        character.hooks.acquire(UNARMED_HOOKS).addDamageDieSteps(1, 'Improved Natural Attack');
      }
    }
  ],
  'Tower Shield Proficiency': [
    { status: 'Tower Shield Proficiency', description: 'Allows use of tower shields without incurring nonproficiency penalties on attack rolls and all Strength-based and Dexterity-based ability and skill checks [2, 37].' }
  ],
  'Shield Specialization (Tower)': [
    {
      status: 'Shield Specialization (Tower)',
      property: 'ac',
      modifierType: 'Generic',
      touchCategory: 'Shield',
      valueResolver: (character: ICharacter) => {
        const hasTowerShield = character.battleGear.some(item =>
          item.name.toLowerCase().includes('tower shield') && item.isEquipped
        );
        return hasTowerShield ? 1 : 0;
      }
    }
  ],
  'Shield Ward': [
    {
      status: 'Shield Ward',
      description: 'You apply your shield bonus to your touch AC, and on checks or rolls to resist bull rush, disarm, grapple, overrun, or trip attempts against you.',
      callback: (character: ICharacter) => {
        character.hooks.acquire(ARMOR_CLASS_HOOKS).bookApplyShieldToTouch();
      }
    },
    {
      status: 'Shield Ward',
      property: 'Bull rush (Defense)',
      modifierType: 'Shield',
      valueResolver: (character: ICharacter) => GetShieldBonus(character)
    },
    {
      status: 'Shield Ward',
      property: 'Disarm (Defense)',
      modifierType: 'Shield',
      valueResolver: (character: ICharacter) => GetShieldBonus(character)
    },
    {
      status: 'Shield Ward',
      property: 'Grapple (Defense)',
      modifierType: 'Shield',
      valueResolver: (character: ICharacter) => GetShieldBonus(character)
    },
    {
      status: 'Shield Ward',
      property: 'Overrun (Defense)',
      modifierType: 'Shield',
      valueResolver: (character: ICharacter) => GetShieldBonus(character)
    },
    {
      status: 'Shield Ward',
      property: 'Trip (Defense)',
      modifierType: 'Shield',
      valueResolver: (character: ICharacter) => GetShieldBonus(character)
    }
  ],
  'Simple Weapon Proficiency': [
    { status: 'Simple Weapon Proficiency', description: 'Removes the -4 nonproficiency penalty when using simple weapons [38].' }
  ],
  'Skill Focus': [
    {
      status: 'Skill Focus',
      description: 'You get a +3 bonus on all checks involving the selected skill. This feat can be gained multiple times for different skills [22].',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const skillParam = params?.[0]?.trim();
        if (!skillParam) return;
        const targetLower = skillParam.toLowerCase();
        const canonicalSkill =
          Object.keys(SkillsAbilities).find(k => k.toLowerCase() === targetLower) ||
          character.skills.find(s => s.name.toLowerCase() === targetLower)?.name ||
          skillParam;
        EffectFactory({
          status: `Skill Focus (${skillParam})`,
          property: canonicalSkill,
          modifierType: 'Generic',
          value: 3
        }).ApplyEffect(character);
      }
    } as MutatingEffectData
  ],
  'Song of the Heart': [
    { status: 'Song of the Heart', property: 'Inspire Courage', modifierType: 'Generic', value: 1 },
    { status: 'Song of the Heart', property: 'Inspire Competence', modifierType: 'Generic', value: 1 },
    { status: 'Song of the Heart', property: 'Inspire Greatness', modifierType: 'Generic', value: 1 },
    { status: 'Song of the Heart', property: 'Inspire Heroics', modifierType: 'Generic', value: 1 }
  ],
  'Spell Focus': [
    {
      status: 'Spell Focus',
      description: 'Add +1 to the Difficulty Class for all saving throws against spells from the selected school of magic. This feat can be gained multiple times for different schools [39].',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const schoolParam = params?.[0]?.trim();
        if (!schoolParam) return;
        const propName = `spellFocus (${schoolParam})`;
        const prop = character.GetModifiableProperty(propName);
        if (!character.HasPropertyInitialized(propName)) {
          character.registerProperty(propName, prop);
        }
        prop.applyEffect(
          new StaticPropertyEffect({
            status: `Spell Focus (${schoolParam})`,
            property: propName,
            modifierType: 'Generic',
            value: 1
          })
        );
      }
    } as MutatingEffectData
  ],
  'Greater Spell Focus': [
    {
      status: 'Greater Spell Focus',
      description: 'Add +1 to the Difficulty Class for all saving throws against spells from the selected school of magic. This bonus stacks with Spell Focus [40]. This feat can be gained multiple times for different schools [40].',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const schoolParam = params?.[0]?.trim();
        if (!schoolParam) return;
        const propName = `spellFocus (${schoolParam})`;
        const prop = character.GetModifiableProperty(propName);
        if (!character.HasPropertyInitialized(propName)) {
          character.registerProperty(propName, prop);
        }
        prop.applyEffect(
          new StaticPropertyEffect({
            status: `Greater Spell Focus (${schoolParam})`,
            property: propName,
            modifierType: 'Generic',
            value: 1
          })
        );
      }
    } as MutatingEffectData
  ],
  'Spell Mastery': [
    { status: 'Spell Mastery', description: 'You can prepare some spells without a spellbook [41].' }
  ],
  'Spell Penetration': [
    { status: 'Spell Penetration', description: '+2 bonus on caster level checks (1d20 + caster level) made to overcome a creature\'s spell resistance.' }
  ],
  'Greater Spell Penetration': [
    { status: 'Greater Spell Penetration', description: '+2 bonus on caster level checks made to overcome a creature\'s spell resistance. This bonus stacks with Spell Penetration [42].' }
  ],
  'Stealthy': [
    { status: 'Stealthy', property: 'Hide', modifierType: 'Generic', value: 2 },
    { status: 'Stealthy', property: 'Move Silently', modifierType: 'Generic', value: 2 }
  ],
  'Superior Unarmed Strike': [
    { status: 'Superior Unarmed Strike', description: 'Your unarmed strikes deal more damage [48].' },
    {
      status: 'Superior Unarmed Strike',
      callback: (character: ICharacter) => {
        character.hooks.acquire(UNARMED_HOOKS).enableSuperiorNonMonkProgression(
          () => character.HD || 1,
          4,
          'Superior Unarmed Strike'
        );
      }
    }
  ],
  'Toughness': [
    { status: 'Toughness', description: 'You gain +3 hit points. This feat can be gained multiple times, and its effects stack [37, 43].' },
    { status: 'Toughness', property: 'maxHpBonus', modifierType: 'Generic', value: 3 }
  ],
  'Improved Toughness': [
    { status: 'Improved Toughness', description: 'You gain a number of hit points equal to your current Hit Dice.' },
    {
      status: 'Improved Toughness',
      property: 'maxHpBonus',
      modifierType: 'Generic',
      valueResolver: (character: Readonly<ICharacter>) => Math.max(1, character.HD || 1)
    }
  ],
  'Track': [
    { status: 'Track', description: 'You can use the Survival skill to track creatures [41].' }
  ],
  'Two-Weapon Fighting': [
    { status: 'Two-Weapon Fighting', description: 'Reduce the attack penalties for fighting with two weapons [41].' },
    {
      status: 'Two-Weapon Fighting',
      callback: (character: ICharacter) => {
        character.hooks.acquire(TWF_HOOKS).enableReducedPenalties('Two-Weapon Fighting');
      }
    }
  ],
  'Two-Weapon Defense': [
    { status: 'Two-Weapon Defense', property: 'ac', modifierType: 'Shield', value: 1 }
  ],
  'Improved Two-Weapon Fighting': [
    { status: 'Improved Two-Weapon Fighting', description: 'You get a second attack with your off-hand weapon [44].' },
    {
      status: 'Improved Two-Weapon Fighting',
      callback: (character: ICharacter) => {
        character.hooks.acquire(TWF_HOOKS).grantOffHandIteratives(2, 'Improved Two-Weapon Fighting');
      }
    }
  ],
  'Greater Two-Weapon Fighting': [
    { status: 'Greater Two-Weapon Fighting', description: 'You get a third attack with your off-hand weapon [42, 44].' },
    {
      status: 'Greater Two-Weapon Fighting',
      callback: (character: ICharacter) => {
        character.hooks.acquire(TWF_HOOKS).grantOffHandIteratives(3, 'Greater Two-Weapon Fighting');
      }
    }
  ],
  'Weapon Finesse': [
    { status: 'Weapon Finesse', description: 'You may use your Dexterity modifier instead of your Strength modifier on attack rolls [45].' },
    {
      status: 'Weapon Finesse',
      callback: (character: ICharacter) => {
        character.hooks.acquire(WEAPON_HOOKS).allowAttackAbility(
          w => w.rangeType === 'Melee' && w.isFinessable,
          () => character.abilities.Dex,
          'Weapon Finesse'
        );
        if (character.meleeTouchAttack instanceof TouchAttackBonus && character.abilities.Dex) {
          character.meleeTouchAttack.allowAttackAbility(character.abilities.Dex);
        }
      }
    }
  ],
  'Weapon Focus': [
    {
      status: 'Weapon Focus',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const weaponParam = params?.[0];
        if (!weaponParam) return;
        character.hooks.acquire(WEAPON_HOOKS).bookAttackBonus(weaponParam, {
          status: `Weapon Focus (${weaponParam})`,
          modifierType: 'Generic',
          value: 1
        });
      }
    } as MutatingEffectData
  ],
  'Weapon Specialization': [
    {
      status: 'Weapon Specialization',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const weaponParam = params?.[0];
        if (!weaponParam) return;
        character.hooks.acquire(WEAPON_HOOKS).bookDamageBonus(weaponParam, {
          status: `Weapon Specialization (${weaponParam})`,
          modifierType: 'Generic',
          value: 2
        });
      }
    } as MutatingEffectData
  ],
  'Greater Weapon Focus': [
    {
      status: 'Greater Weapon Focus',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const weaponParam = params?.[0];
        if (!weaponParam) return;
        character.hooks.acquire(WEAPON_HOOKS).bookAttackBonus(weaponParam, {
          status: `Greater Weapon Focus (${weaponParam})`,
          modifierType: 'Generic',
          value: 1
        });
      }
    } as MutatingEffectData
  ],
  'Greater Weapon Specialization': [
    {
      status: 'Greater Weapon Specialization',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const weaponParam = params?.[0];
        if (!weaponParam) return;
        character.hooks.acquire(WEAPON_HOOKS).bookDamageBonus(weaponParam, {
          status: `Greater Weapon Specialization (${weaponParam})`,
          modifierType: 'Generic',
          value: 2
        });
      }
    } as MutatingEffectData
  ],
  'Empower Spell': [
    { status: 'Empower Spell', description: 'All variable, numeric effects of an empowered spell are increased by one-half. Uses a spell slot two levels higher [49].' },
    { status: 'Empower Spell', callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.empowered); } }
  ],
  'Enlarge Spell': [
    { status: 'Enlarge Spell', description: 'An enlarged spell has its range doubled. Uses a spell slot one level higher [50].' },
    { status: 'Enlarge Spell', callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.enlarged); } }
  ],
  'Extend Spell': [
    { status: 'Extend Spell', description: 'An extended spell lasts twice as long as normal. Uses a spell slot one level higher [12].' },
    { status: 'Extend Spell', callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.extended); } }
  ],
  'Heighten Spell': [
    { status: 'Heighten Spell', description: 'A heightened spell has a higher spell level than normal (up to a maximum of 9th level), increasing all effects dependent on spell level. Is prepared and cast as a spell of its effective level [51].' },
    { status: 'Heighten Spell', callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.heightened); } }
  ],
  'Maximize Spell': [
    { status: 'Maximize Spell', description: 'All variable, numeric effects of a maximized spell are maximized. Uses a spell slot three levels higher [52].' },
    { status: 'Maximize Spell', callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.maximized); } }
  ],
  'Quicken Spell': [
    { status: 'Quicken Spell', description: 'Cast a spell as a free action. Uses a spell slot four levels higher. Does not provoke an attack of opportunity [53, 54].' },
    { status: 'Quicken Spell', callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.quickened); } }
  ],
  'Silent Spell': [
    { status: 'Silent Spell', description: 'A silent spell can be cast with no verbal components. Uses a spell slot one level higher [55].' },
    { status: 'Silent Spell', callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.silent); } }
  ],
  'Still Spell': [
    { status: 'Still Spell', description: 'A stilled spell can be cast with no somatic components. Uses a spell slot one level higher [56].' },
    { status: 'Still Spell', callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.still); } }
  ],
  'Widen Spell': [
    { status: 'Widen Spell', description: 'An area spell\'s area is doubled. Uses a spell slot three levels higher [57].' },
    { status: 'Widen Spell', callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.widened); } }
  ],
  'Cooperative Spell': [
    {
      status: 'Cooperative Spell',
      description: 'When cast simultaneously with another caster who has this feat, add +2 to caster level checks to overcome SR and +1 to the spell\'s save DC (Complete Arcane, p. 77). +0 spell slot adjustment.',
      callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.cooperative); }
    }
  ],
  'Sculpt Spell': [
    {
      status: 'Sculpt Spell',
      description: 'Modify an area spell into a cylinder, four 10-ft. cubes, a 20-ft. ball, a 40-ft. cone, or a 120-ft. line. Uses a spell slot one level higher (Complete Arcane, p. 83).',
      callback: (character: ICharacter) => { character.hooks.acquire(SPELLCASTING_HOOKS).registerMetamagic(METAMAGIC_DEFINITIONS.sculpted); }
    }
  ],
  'Cloudy Conjuration': [
    {
      status: 'Cloudy Conjuration',
      description: 'Whenever you cast a Conjuration spell, a 5-ft. radius cloud of sickening smoke appears adjacent to you or the spell\'s origin for 1 round (Complete Mage, p. 40).'
    }
  ],
  'Metamagic School Focus': [
    {
      status: 'Metamagic School Focus',
      description: '3/day: reduce the level adjustment of a metamagic feat applied to a spell from your chosen school by 1 level (Complete Mage, p. 45).',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Metamagic School Focus')) {
          character.actions.push('Metamagic School Focus');
        }
      }
    }
  ],
  'Brew Potion': [
    { status: 'Brew Potion', description: 'You can create a potion of any 3rd-level or lower spell that you know and that targets one or more creatures (Caster Level 3rd prerequisite) [3].' }
  ],
  'Craft Magic Arms and Armor': [
    { status: 'Craft Magic Arms and Armor', description: 'You can create any magic weapon, armor, or shield whose prerequisites you meet (Caster Level 5th prerequisite) [58].' }
  ],
  'Craft Rod': [
    { status: 'Craft Rod', description: 'You can create any rod whose prerequisites you meet (Caster Level 9th prerequisite) [59].' }
  ],
  'Craft Staff': [
    { status: 'Craft Staff', description: 'You can create any staff whose prerequisites you meet (Caster Level 12th prerequisite) [60].' }
  ],
  'Craft Wand': [
    { status: 'Craft Wand', description: 'You can create a wand of any 4th-level or lower spell that you know (Caster Level 5th prerequisite) [61].' }
  ],
  'Craft Wondrous Item': [
    { status: 'Craft Wondrous Item', description: 'You can create any wondrous item whose prerequisites you meet (Caster Level 3rd prerequisite) [61].' }
  ],
  'Forge Ring': [
    { status: 'Forge Ring', description: 'You can create any ring whose prerequisites you meet (Caster Level 12th prerequisite) [62].' }
  ],
  'Scribe Scroll': [
    { status: 'Scribe Scroll', description: 'You can create a scroll of any spell that you know or have in your spellbook (Caster Level 1st prerequisite) [32, 35].' }
  ],
  'Rapid Shot': [
    { status: 'Rapid Shot', description: 'You can get one extra attack per round with a ranged weapon at your highest BAB. All attacks in the round take a -2 penalty.' },
    {
      status: 'Rapid Shot',
      callback: (character: ICharacter) => {
        character.hooks.acquire(FULL_ATTACK_HOOKS).bookExtraAttack({
          id: 'rapid_shot',
          penaltyLabel: 'Rapid Shot',
          extraAttackTooltip: 'Rapid Shot extra attack',
          rolzTag: 'Rapid Shot Attack',
          count: 1,
          attackPenalty: -2,
          exclusiveGroup: 'flurry_or_rapid',
          priority: 5,
          weaponPredicate: w => w.rangeType === 'Ranged'
        });
      }
    }
  ],
  'Sacred Flames': [
    {
      status: 'Sacred Flames',
      description: 'Additional damage equal to the sacred fist\'s class level plus his Wisdom modifier (if any).',
      callback: (character: ICharacter) => {
        if (!character.actions.includes('Sacred Flames')) {
          character.actions.push('Sacred Flames');
        }
      }
    }
  ],
  'Expeditious Dodge': [
    {
      status: 'Expeditious Dodge',
      description: 'If you move at least 40 feet in a round, you gain a +2 dodge bonus to Armor Class until the start of your next turn.'
    },
    {
      status: 'Expeditious Dodge',
      property: 'ac',
      modifierType: 'Dodge',
      valueResolver: (character: Readonly<ICharacter>) => {
        const hasMovedEnough = character.statuses.some(s => {
          if (s.name.startsWith('Moved ')) {
            const match = s.name.match(/Moved (\d+) feet/);
            if (match) {
              const feet = parseInt(match[1], 10);
              return feet >= 40;
            }
          }
          return false;
        });
        return hasMovedEnough ? 2 : 0;
      }
    }
  ],
  'Darkstalker': [
    {
      status: 'Darkstalker',
      description: 'When you hide, creatures with blindsense, blindsight, scent, or tremorsense must make a Listen check or a Spot check (whichever DC is higher) to notice you, just as sighted creatures would make Spot checks to detect you.'
    }
  ],
  'Shadow Blade Technique': [
    {
      status: 'Shadow Blade Technique',
      description: 'When you make a melee attack with one of the Shadow Hand discipline\'s preferred weapons, you can roll two d20s for the attack roll. If both rolls would hit, you can choose to take the lower roll to deal +1d6 cold damage.'
    }
  ],
  'Desert Wind Dodge': [
    {
      status: 'Desert Wind Dodge',
      description: 'If you move at least 10 feet from your original position during your turn, you gain a +1 dodge bonus to AC and deal +1 fire damage with any Desert Wind strike or melee attack until the start of your next turn (ToB p. 29).'
    },
    {
      status: 'Desert Wind Dodge',
      property: 'ac',
      modifierType: 'Dodge',
      valueResolver: (character: Readonly<ICharacter>) => {
        const hasMovedEnough = character.statuses.some(s => {
          if (s.name.startsWith('Moved ')) {
            const match = s.name.match(/Moved (\d+) feet/);
            if (match) {
              return parseInt(match[1], 10) >= 10;
            }
          }
          return false;
        });
        return hasMovedEnough ? 1 : 0;
      }
    },
    {
      status: 'Desert Wind Dodge',
      property: 'meleeDamageBonus',
      modifierType: 'Generic',
      valueResolver: (character: Readonly<ICharacter>) => {
        const hasMovedEnough = character.statuses.some(s => {
          if (s.name.startsWith('Moved ')) {
            const match = s.name.match(/Moved (\d+) feet/);
            if (match) {
              return parseInt(match[1], 10) >= 10;
            }
          }
          return false;
        });
        return hasMovedEnough ? 1 : 0;
      }
    }
  ],
  'Melee Weapon Mastery': [
    {
      status: 'Melee Weapon Mastery',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const weaponParam = params?.[0];
        if (!weaponParam) return;
        const weaponRules = character.hooks.acquire(WEAPON_HOOKS);
        weaponRules?.bookAttackBonus(weaponParam, {
          status: `Melee Weapon Mastery (${weaponParam})`,
          modifierType: 'Generic',
          value: 2
        });
        weaponRules?.bookDamageBonus(weaponParam, {
          status: `Melee Weapon Mastery (${weaponParam})`,
          modifierType: 'Generic',
          value: 2
        });
      }
    } as MutatingEffectData
  ],
  'Martial Study': [
    {
      status: 'Martial Study',
      callback: (character: ICharacter, args: Record<string, unknown>) => {
        const params = args['params'] as string[] | undefined;
        const maneuverParam = params?.[0] || '';
        if (/burning\s+blade/i.test(maneuverParam)) {
          if (!character.actions.includes('Burning Blade')) {
            character.actions.push('Burning Blade');
          }
        }
      }
    } as MutatingEffectData
  ],
  'Weapon Familiarity': [
    {
      status: 'Weapon Familiarity',
      description: 'Treats designated exotic weapons as martial weapons.'
    }
  ],
  'Sand Dancer': [
    {
      status: 'Sand Dancer',
      description: 'When you tumble into a square adjacent to a foe and make an attack on sand/loose earth, the foe must make a Reflex save or be blinded for 1 round (Sandstorm p. 52).'
    }
  ]
};

registerActions({
  'Metamagic School Focus': {
    statusName: 'Metamagic School Focus',
    category: 'feat',
    actionType: 'free',
    maxDailyUsesResolver: () => 3,
    calculateDuration: () => 0,
    effects: [
      {
        status: 'Metamagic School Focus',
        description: 'Reduce the level adjustment of a metamagic feat applied to a spell of your chosen school by 1 level (Complete Mage, p. 45).'
      }
    ]
  }
});

