import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ParsePreparedSlotsSpontaneous } from '../character/parsers/prepared_spells';
import { ParseKnownSpellsSpontaneous } from '../character/parsers/known_spells';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect } from '../character/state/effects';

export const Sorcerer: ClassData = createClassData({
  name: 'Sorcerer',
  HD: '1d4',
  skillPointsPerLevel: 2,
  skills: [
    'Bluff',
    'Concentration',
    'Craft',
    'Knowledge (arcana)',
    'Profession',
    'Spellcraft'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Summon Familiar',
    'Weapon Proficiency'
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
    /*level: 10*/{ bab: 5, Fort: 3, Ref: 3, Will: 7 },
    /*level: 11*/{ bab: 5, Fort: 3, Ref: 3, Will: 7 },
    /*level: 12*/{ bab: 6, Fort: 4, Ref: 4, Will: 8 },
    /*level: 13*/{ bab: 6, Fort: 4, Ref: 4, Will: 8 },
    /*level: 14*/{ bab: 7, Fort: 4, Ref: 4, Will: 9 },
    /*level: 15*/{ bab: 7, Fort: 5, Ref: 5, Will: 9 },
    /*level: 16*/{ bab: 8, Fort: 5, Ref: 5, Will: 10 },
    /*level: 17*/{ bab: 8, Fort: 5, Ref: 5, Will: 10 },
    /*level: 18*/{ bab: 9, Fort: 6, Ref: 6, Will: 11 },
    /*level: 19*/{ bab: 9, Fort: 6, Ref: 6, Will: 11 },
    /*level: 20*/{ bab: 10, Fort: 6, Ref: 6, Will: 12 }
  ],

  AddSpecialProps(character: ICharacter) {
    const level = character.GetClassLevel('Sorcerer');
    if (level <= 0) return;

    character.Special.applyEffect(new DescriptionEffect({
      status: 'Summon Familiar',
      description: 'Can obtain a familiar; grants alertness and special abilities while within arm\'s reach.'
    }));
  },

  spellCastingData: {
    casterClass: 'Sorcerer',
    type: 'Arcane',
    preparation: 'Spontaneous',
    bonusSpellAbility: 'Cha',
    // PHB Table 3-16: Sorcerer Spells per Day (Levels 0-9)
    spellSlots: [
      /* 0 */ [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 1 */ [5, 3, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 2 */ [6, 4, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 3 */ [6, 5, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 4 */ [6, 6, 3, 0, 0, 0, 0, 0, 0, 0],
      /* 5 */ [6, 6, 4, 0, 0, 0, 0, 0, 0, 0],
      /* 6 */ [6, 6, 5, 3, 0, 0, 0, 0, 0, 0],
      /* 7 */ [6, 6, 6, 4, 0, 0, 0, 0, 0, 0],
      /* 8 */ [6, 6, 6, 5, 3, 0, 0, 0, 0, 0],
      /* 9 */ [6, 6, 6, 6, 4, 0, 0, 0, 0, 0],
      /*10 */ [6, 6, 6, 6, 5, 3, 0, 0, 0, 0],
      /*11 */ [6, 6, 6, 6, 6, 4, 0, 0, 0, 0],
      /*12 */ [6, 6, 6, 6, 6, 5, 3, 0, 0, 0],
      /*13 */ [6, 6, 6, 6, 6, 6, 4, 0, 0, 0],
      /*14 */ [6, 6, 6, 6, 6, 6, 5, 3, 0, 0],
      /*15 */ [6, 6, 6, 6, 6, 6, 6, 4, 0, 0],
      /*16 */ [6, 6, 6, 6, 6, 6, 6, 5, 3, 0],
      /*17 */ [6, 6, 6, 6, 6, 6, 6, 6, 4, 0],
      /*18 */ [6, 6, 6, 6, 6, 6, 6, 6, 5, 3],
      /*19 */ [6, 6, 6, 6, 6, 6, 6, 6, 6, 4],
      /*20 */ [6, 6, 6, 6, 6, 6, 6, 6, 6, 6]
    ],
    // PHB Table 3-17: Sorcerer Spells Known (Levels 0-9)
    spellsKnown: [
      /* 0 */ [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 1 */ [4, 2, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 2 */ [5, 2, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 3 */ [5, 3, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 4 */ [6, 3, 1, 0, 0, 0, 0, 0, 0, 0],
      /* 5 */ [6, 4, 2, 0, 0, 0, 0, 0, 0, 0],
      /* 6 */ [7, 4, 2, 1, 0, 0, 0, 0, 0, 0],
      /* 7 */ [7, 5, 3, 2, 0, 0, 0, 0, 0, 0],
      /* 8 */ [8, 5, 3, 2, 1, 0, 0, 0, 0, 0],
      /* 9 */ [8, 5, 4, 3, 2, 0, 0, 0, 0, 0],
      /*10 */ [9, 5, 4, 3, 2, 1, 0, 0, 0, 0],
      /*11 */ [9, 5, 5, 4, 3, 2, 0, 0, 0, 0],
      /*12 */ [9, 5, 5, 4, 3, 2, 1, 0, 0, 0],
      /*13 */ [9, 5, 5, 4, 4, 3, 2, 0, 0, 0],
      /*14 */ [9, 5, 5, 4, 4, 3, 2, 1, 0, 0],
      /*15 */ [9, 5, 5, 4, 4, 4, 3, 2, 0, 0],
      /*16 */ [9, 5, 5, 4, 4, 4, 3, 2, 1, 0],
      /*17 */ [9, 5, 5, 4, 4, 4, 3, 3, 2, 0],
      /*18 */ [9, 5, 5, 4, 4, 4, 3, 3, 2, 1],
      /*19 */ [9, 5, 5, 4, 4, 4, 3, 3, 3, 2],
      /*20 */ [9, 5, 5, 4, 4, 4, 3, 3, 3, 3]
    ],
    spells: {},
    getKnownSpells(character: Readonly<ICharacter>, _maxLevel: number, domains?: string[]) {
      return ParseKnownSpellsSpontaneous(character, 'Sorcerer', domains);
    },
    ParsePreparedSpellsMethod: ParsePreparedSlotsSpontaneous,
    ConsumeSpellSlot: (docId: string, slotData: any, adapter: any) => {
      return adapter.DecrementSpontaneousSlots(docId, slotData.casterClassName, slotData.spellLevel);
    },
    ReplenishSpellSlots: (docId: string, adapter: any) => {
      return adapter.ReplenishSpontaneousSlots(docId, 'Sorcerer');
    }
  }
});

ClassesData.set('Sorcerer', Sorcerer);
