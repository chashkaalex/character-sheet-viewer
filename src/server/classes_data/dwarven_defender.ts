import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, StaticPropertyEffect } from '../character/state/effects';
import { registerActions } from '../character/actions/actions_effects';

/**
 * Dwarven Defender Prestige Class (Dungeon Master's Guide, p. 186).
 */
export const DwarvenDefender: ClassData = createClassData({
  name: 'Dwarven Defender',
  HD: '1d12',
  skillPointsPerLevel: 2,
  skills: [
    'Craft',
    'Listen',
    'Sense Motive',
    'Spot'
  ],
  acAbilityName: 'Dex',
  classAbilities: [
    'AC Bonus',
    'Defensive Stance',
    'Uncanny Dodge',
    'Trap Sense',
    'Damage Reduction',
    'Improved Uncanny Dodge',
    'Mobile Defense'
  ],
  levelTable: [
    /*level: 0*/ { bab: 0, Fort: 0, Ref: 0, Will: 0 },
    /*level: 1*/ { bab: 1, Fort: 2, Ref: 0, Will: 2, ac: 1 },
    /*level: 2*/ { bab: 2, Fort: 3, Ref: 0, Will: 3, ac: 1 },
    /*level: 3*/ { bab: 3, Fort: 3, Ref: 1, Will: 3, ac: 1 },
    /*level: 4*/ { bab: 4, Fort: 4, Ref: 1, Will: 4, ac: 2 },
    /*level: 5*/ { bab: 5, Fort: 4, Ref: 1, Will: 4, ac: 2 },
    /*level: 6*/ { bab: 6, Fort: 5, Ref: 2, Will: 5, ac: 2 },
    /*level: 7*/ { bab: 7, Fort: 5, Ref: 2, Will: 5, ac: 3 },
    /*level: 8*/ { bab: 8, Fort: 6, Ref: 2, Will: 6, ac: 3 },
    /*level: 9*/ { bab: 9, Fort: 6, Ref: 3, Will: 6, ac: 3 },
    /*level: 10*/{ bab: 10, Fort: 7, Ref: 3, Will: 7, ac: 4 }
  ],
  AddSpecialProps(character: ICharacter) {
    const level = character.GetClassLevel('Dwarven Defender');
    if (level <= 0) return;

    const uses = Math.ceil(level / 2);
    character.Special.applyEffect(new DescriptionEffect({
      status: `Defensive Stance (${uses}/day)`,
      description: '+2 Str, +4 Con, +2 resistance on all saves, +4 dodge bonus to AC while immovable.'
    }));
    if (!character.actions.includes('Defensive Stance')) {
      character.actions.push('Defensive Stance');
    }

    if (level >= 6) {
      const drValue = level >= 10 ? 6 : 3;
      character.dr.applyEffect(new StaticPropertyEffect({
        status: 'Dwarven Defender DR',
        property: 'dr',
        modifierType: 'Generic',
        value: drValue
      }));
    }
  }
});

registerActions({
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
  }
});

ClassesData.set('Dwarven Defender', DwarvenDefender);
