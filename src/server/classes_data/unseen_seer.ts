import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { EffectFactory } from '../character/state/effects';

export const UnseenSeer: ClassData = createClassData({
  name: 'Unseen Seer',
  HD: '1d4',
  skillPointsPerLevel: 6,
  skills: [
    'Bluff',
    'Concentration',
    'Decipher Script',
    'Diplomacy',
    'Disguise',
    'Escape Artist',
    'Forgery',
    'Gather Information',
    'Hide',
    'Knowledge (arcana)',
    'Knowledge (architecture and engineering)',
    'Knowledge (dungeoneering)',
    'Knowledge (geography)',
    'Knowledge (history)',
    'Knowledge (local)',
    'Knowledge (nature)',
    'Knowledge (nobility and royalty)',
    'Knowledge (religion)',
    'Knowledge (the planes)',
    'Listen',
    'Move Silently',
    'Profession',
    'Search',
    'Sense Motive',
    'Sleight of Hand',
    'Spellcraft',
    'Spot'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Damage Bonus',
    'Advanced Learning',
    'Silent Spell',
    'Divination Spell Power',
    'Guarded Mind'
  ],

  levelTable: [
    /*level: 0*/ { bab: 0, Fort: 0, Ref: 0, Will: 0 },
    /*level: 1*/ { bab: 0, Fort: 0, Ref: 0, Will: 2 },
    /*level: 2*/ { bab: 1, Fort: 0, Ref: 0, Will: 3 },
    /*level: 3*/ { bab: 2, Fort: 1, Ref: 1, Will: 3 },
    /*level: 4*/ { bab: 3, Fort: 1, Ref: 1, Will: 4 },
    /*level: 5*/ { bab: 3, Fort: 1, Ref: 1, Will: 4 },
    /*level: 6*/ { bab: 4, Fort: 2, Ref: 2, Will: 5 },
    /*level: 7*/ { bab: 5, Fort: 2, Ref: 2, Will: 5 },
    /*level: 8*/ { bab: 6, Fort: 2, Ref: 2, Will: 6 },
    /*level: 9*/ { bab: 6, Fort: 3, Ref: 3, Will: 6 },
    /*level: 10*/{ bab: 7, Fort: 3, Ref: 3, Will: 7 }
  ],

  spellCastingData: {
    casterClass: 'Beguiler', // Prestige Class that advances an existing class
    type: 'Arcane',
    bonusSpellAbility: 'Int'
  },

  AddSpecialProps(character: ICharacter) {
    const level = character.GetClassLevel('Unseen Seer');
    if (level <= 0) return;

    if (level >= 3) {
      EffectFactory({
        status: 'Unseen Seer',
        property: 'schoolSpellPowerDefaultTier',
        modifierType: 'Generic',
        value: Math.floor(level / 3)
      }).ApplyEffect(character);
    }

    const bonusDice = Math.floor((level + 2) / 3); // +1d6 at 1st, 4th, 7th, 10th level
    if (bonusDice > 0) {
      const sneakProp = character.GetModifiableProperty('sneakAttackDice');
      if (!character.HasPropertyInitialized('sneakAttackDice')) {
        character.registerProperty('sneakAttackDice', sneakProp);
      }
      EffectFactory({
        status: 'Unseen Seer',
        property: 'sneakAttackDice',
        modifierType: 'Generic',
        valueResolver: (char: Readonly<ICharacter>) =>
          char.GetModifiableProperty('hasBasePrecisionDamage').currentScore > 0 ? bonusDice : 0
      }).ApplyEffect(character);
    }
  }
});

ClassesData.set('Unseen Seer', UnseenSeer);

