import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect } from '../character/state/effects';

/**
 * Master Specialist (Complete Mage, p. 70).
 * 10-level arcane prestige class for specialist wizards:
 * - d4 HD, 1/2 BAB, Poor Fort/Ref, Good Will, 2 + Int skill points/level
 * - Full arcane spellcasting progression (advances Wizard)
 * - Class features: Skill Focus (Spellcraft) (Lv 1), Expanded Spellbook (Lv 2, 5, 8),
 *   Greater Spell Focus (Lv 3), Minor/Moderate/Major School Esoterica (Lv 4, 7, 10),
 *   Caster Level Increase +1/+2 for specialist school (Lv 6, 9).
 */
export const MasterSpecialist: ClassData = createClassData({
  name: 'Master Specialist',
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
    'Skill Focus (Spellcraft)',
    'Expanded Spellbook',
    'Greater Spell Focus',
    'Minor School Esoterica',
    'Caster Level Increase',
    'Moderate School Esoterica',
    'Major School Esoterica'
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
    const level = character.GetClassLevel('Master Specialist');
    if (level <= 0) return;

    if (level >= 2) {
      const count = level >= 8 ? 3 : level >= 5 ? 2 : 1;
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Expanded Spellbook',
        description: `Add ${count} extra specialist-school spell(s) to your spellbook.`
      }));
    }

    if (level >= 4) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Minor School Esoterica',
        description: 'Gain the minor esoterica benefit for your chosen specialist school (Complete Mage, p. 71).'
      }));
    }

    if (level >= 6) {
      const clBonus = level >= 9 ? 2 : 1;
      character.Special.applyEffect(new DescriptionEffect({
        status: `Caster Level Increase (+${clBonus})`,
        description: `Add +${clBonus} to your caster level when casting spells of your chosen specialist school.`
      }));
    }

    if (level >= 7) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Moderate School Esoterica',
        description: 'Gain the moderate esoterica benefit for your chosen specialist school (Complete Mage, p. 71).'
      }));
    }

    if (level >= 10) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Major School Esoterica',
        description: 'Gain the major esoterica benefit for your chosen specialist school (Complete Mage, p. 71).'
      }));
    }
  }
});

ClassesData.set('Master Specialist', MasterSpecialist);
