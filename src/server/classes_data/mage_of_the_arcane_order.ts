import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect } from '../character/state/effects';

/**
 * Mage of the Arcane Order (Complete Arcane, p. 48).
 * 10-level arcane prestige class:
 * - d4 HD, 1/2 BAB, Poor Fort/Ref, Good Will, 2 + Int skill points/level
 * - Full arcane spellcasting progression (advances Wizard)
 * - Class features: Guild Member (Lv 1), Spellpool I/II/III (Lv 1, 4, 7),
 *   Bonus Metamagic Feat (Lv 2, 6), New Language (Lv 3, 5), Regent (Lv 10).
 */
export const MageOfTheArcaneOrder: ClassData = createClassData({
  name: 'Mage of the Arcane Order',
  HD: '1d4',
  skillPointsPerLevel: 2,
  skills: [
    'Concentration',
    'Craft',
    'Decipher Script',
    'Knowledge',
    'Profession',
    'Spellcraft'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Guild Member',
    'Spellpool I',
    'Spellpool II',
    'Spellpool III',
    'Bonus Metamagic Feat',
    'New Language',
    'Regent'
  ],

  levelTable: [
    /*level: 0*/ { bab: 0, Fort: 0, Ref: 0, Will: 0 },
    /*level: 1*/ { bab: 0, Fort: 0, Ref: 0, Will: 2 },
    /*level: 2*/ { bab: 1, Fort: 0, Ref: 0, Will: 3 },
    /*level: 3*/ { bab: 1, Fort: 1, Ref: 1, Will: 3 },
    /*level: 4*/ { bab: 2, Fort: 1, Ref: 1, Will: 4 },
    /*level: 5*/ { bab: 2, Fort: 1, Ref: 1, Will: 4 },
    /*level: 6*/ { bab: 3, Fort: 2, Ref: 2, Will: 5 },
    /*level: 7*/ { bab: 3, Fort: 2, Ref: 2, Will: 5 },
    /*level: 8*/ { bab: 4, Fort: 2, Ref: 2, Will: 6 },
    /*level: 9*/ { bab: 4, Fort: 3, Ref: 3, Will: 6 },
    /*level: 10*/{ bab: 5, Fort: 3, Ref: 3, Will: 7 }
  ],

  spellCastingData: {
    casterClass: 'Wizard',
    type: 'Arcane',
    bonusSpellAbility: 'Int'
  },

  AddSpecialProps(character: ICharacter) {
    const level = character.GetClassLevel('Mage of the Arcane Order');
    if (level <= 0) return;

    const tier = level >= 7 ? 'III (up to 9th-level spells)' : level >= 4 ? 'II (up to 6th-level spells)' : 'I (up to 3rd-level spells)';
    character.Special.applyEffect(new DescriptionEffect({
      status: `Spellpool ${level >= 7 ? 'III' : level >= 4 ? 'II' : 'I'}`,
      description: `Call arcane spells from the Arcane Order Spellpool ${tier}; up to 1/2 caster level in total spell levels per day.`
    }));

    if (level >= 10) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Regent',
        description: 'Senior member of the Arcane Order (Complete Arcane, p. 50).'
      }));
    }
  }
});

ClassesData.set('Mage of the Arcane Order', MageOfTheArcaneOrder);
