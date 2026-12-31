import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory, StaticPropertyEffect } from '../character/state/effects';
import { Armor } from '../character/gear/items/items';
import { LIFECYCLE_HOOKS } from '../character/state/state';
import { registerActions } from '../character/actions/actions_effects';

export const Barbarian: ClassData = createClassData({
  name: 'Barbarian',
  HD: '1d12',
  skillPointsPerLevel: 4,
  skills: [
    'Climb',
    'Craft',
    'Handle Animal',
    'Intimidate',
    'Jump',
    'Listen',
    'Ride',
    'Survival',
    'Swim'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Fast Movement',
    'Illiteracy',
    'Rage',
    'Uncanny Dodge',
    'Trap Sense',
    'Improved Uncanny Dodge',
    'Damage Reduction',
    'Greater Rage',
    'Indomitable Will',
    'Tireless Rage',
    'Mighty Rage',
    'Weapon Proficiency',
    'Armor Proficiency',
    'Shield Proficiency'
  ],

  levelTable: [
    /*level: 0*/ { bab: 0, Fort: 0, Ref: 0, Will: 0 },
    /*level: 1*/ { bab: 1, Fort: 2, Ref: 0, Will: 0 },
    /*level: 2*/ { bab: 2, Fort: 3, Ref: 0, Will: 0 },
    /*level: 3*/ { bab: 3, Fort: 3, Ref: 1, Will: 1 },
    /*level: 4*/ { bab: 4, Fort: 4, Ref: 1, Will: 1 },
    /*level: 5*/ { bab: 5, Fort: 4, Ref: 1, Will: 1 },
    /*level: 6*/ { bab: 6, Fort: 5, Ref: 2, Will: 2 },
    /*level: 7*/ { bab: 7, Fort: 5, Ref: 2, Will: 2 },
    /*level: 8*/ { bab: 8, Fort: 6, Ref: 2, Will: 2 },
    /*level: 9*/ { bab: 9, Fort: 6, Ref: 3, Will: 3 },
    /*level: 10*/{ bab: 10, Fort: 7, Ref: 3, Will: 3 },
    /*level: 11*/{ bab: 11, Fort: 7, Ref: 3, Will: 3 },
    /*level: 12*/{ bab: 12, Fort: 8, Ref: 4, Will: 4 },
    /*level: 13*/{ bab: 13, Fort: 8, Ref: 4, Will: 4 },
    /*level: 14*/{ bab: 14, Fort: 9, Ref: 4, Will: 4 },
    /*level: 15*/{ bab: 15, Fort: 9, Ref: 5, Will: 5 },
    /*level: 16*/{ bab: 16, Fort: 10, Ref: 5, Will: 5 },
    /*level: 17*/{ bab: 17, Fort: 10, Ref: 5, Will: 5 },
    /*level: 18*/{ bab: 18, Fort: 11, Ref: 6, Will: 6 },
    /*level: 19*/{ bab: 19, Fort: 11, Ref: 6, Will: 6 },
    /*level: 20*/{ bab: 20, Fort: 12, Ref: 6, Will: 6 }
  ],

  AddSpecialProps(character: ICharacter) {
    const level = character.GetClassLevel('Barbarian');
    if (level <= 0) return;

    // Fast Movement (+10 ft. speed when not wearing heavy armor, PHB p. 25)
    character.Special.applyEffect(new DescriptionEffect({
      status: 'Fast Movement',
      description: 'Land speed is faster than the norm for your race by +10 feet when wearing no armor, light armor, or medium armor (and not carrying a heavy load).'
    }));
    EffectFactory({
      status: 'Fast Movement',
      property: 'speed',
      modifierType: 'Generic',
      valueResolver: (char: Readonly<ICharacter>) => {
        const wearsHeavyArmor = (char.battleGear || []).some(
          item => item instanceof Armor && item.isEquipped && item.armorType === 'Heavy'
        );
        return wearsHeavyArmor ? 0 : 10;
      }
    }).ApplyEffect(character);

    if (level < 17) {
      character.hooks.acquire(LIFECYCLE_HOOKS).onStatusRemoved((removedName, char, helpers) => {
        if (removedName !== 'Rage') return;
        const alreadyFatigued = helpers.hasActiveStatus
          ? (helpers.hasActiveStatus('Fatigued') || helpers.hasActiveStatus('Exhausted'))
          : (char.HasStatus('Fatigued') || char.HasStatus('Exhausted'));
        if (!alreadyFatigued) {
          helpers.addStatus('Fatigued', -1);
        }
      });
    }

    // Rage / Greater Rage / Mighty Rage action
    const rageUses = 1 + Math.floor(level / 4);
    const rageTier = level >= 20 ? 'Mighty Rage (+8 Str/Con, +4 Will)' : level >= 11 ? 'Greater Rage (+6 Str/Con, +3 Will)' : 'Rage (+4 Str/Con, +2 Will)';
    character.Special.applyEffect(new DescriptionEffect({
      status: 'Rage',
      description: `${rageTier}, -2 AC, ${rageUses}/day for 3 + newly improved Con modifier rounds.`
    }));
    if (!character.actions.includes('Rage')) {
      character.actions.push('Rage');
    }

    if (level >= 2) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Uncanny Dodge',
        description: 'Retain Dexterity bonus to AC even if caught flat-footed or struck by an invisible attacker.'
      }));
    }

    if (level >= 3) {
      const trapSense = Math.floor(level / 3);
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Trap Sense',
        description: `+${trapSense} bonus on Reflex saves made to avoid traps and +${trapSense} dodge bonus to AC against attacks made by traps.`
      }));
    }

    if (level >= 5) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Improved Uncanny Dodge',
        description: 'Cannot be flanked except by a rogue of at least four levels higher.'
      }));
    }

    // Damage Reduction: DR 1/- at 7th, +1 every 3 levels (10th, 13th, 16th, 19th)
    if (level >= 7) {
      const drValue = Math.floor((level - 4) / 3);
      character.dr.applyEffect(new StaticPropertyEffect({
        status: 'Barbarian Damage Reduction',
        property: 'dr',
        modifierType: 'Generic',
        value: drValue
      }));
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Damage Reduction',
        description: `DR ${drValue}/- against all weapon and natural attacks.`
      }));
    }

    if (level >= 14) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Indomitable Will',
        description: 'While in a rage, gain a +4 bonus on Will saves to resist enchantment spells.'
      }));
    }

    if (level >= 17) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Tireless Rage',
        description: 'No longer become fatigued at the end of a rage.'
      }));
    }
  }
});

registerActions({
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
        property: 'currentHpBonus',
        modifierType: 'Generic',
        description: 'Temporary Constitution increase grants +2/+3/+4 HP per Hit Die while raging.',
        valueResolver: (character: Readonly<ICharacter>) => {
          const lvl = character.GetClassLevel('Barbarian');
          const conBonus = lvl >= 20 ? 8 : lvl >= 11 ? 6 : 4;
          return Math.floor(conBonus / 2) * Math.max(1, character.HD || 1);
        }
      }
    ]
  }
});

ClassesData.set('Barbarian', Barbarian);
