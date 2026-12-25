import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory, StaticPropertyEffect } from '../character/state/effects';

export const Warblade: ClassData = createClassData({
  name: 'Warblade',
  HD: '1d12',
  skillPointsPerLevel: 4,
  bonusFeatLevels: [5, 9, 13, 17],
  skills: [
    'Balance',
    'Climb',
    'Concentration',
    'Craft',
    'Diplomacy',
    'Intimidate',
    'Jump',
    'Knowledge (history)',
    'Knowledge (local)',
    'Martial Lore',
    'Swim',
    'Tumble'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Battle Clarity',
    'Weapon Aptitude',
    'Uncanny Dodge',
    'Battle Ardor',
    'Improved Uncanny Dodge',
    'Battle Cunning',
    'Battle Skill',
    'Battle Mastery',
    'Stance Mastery',
    'Maneuvers Known',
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
    const level = character.GetClassLevel('Warblade');
    if (level <= 0) return;

    // Battle Clarity (Reflex saves): +Int bonus (insight) to Reflex saves when not flat-footed (ToB p. 22)
    character.Special.applyEffect(new DescriptionEffect({
      status: 'Battle Clarity',
      description: 'Gain an insight bonus equal to your Intelligence bonus (if any) on Reflex saves while not flat-footed.'
    }));
    EffectFactory({
      status: 'Battle Clarity',
      property: 'Weapons',
      callback: (char: ICharacter) => {
        const intMod = Math.max(0, char.abilities.Int?.modifier || 0);
        if (intMod > 0) {
          char.saves.Ref.applyEffect(new StaticPropertyEffect({
            status: 'Battle Clarity',
            property: 'Ref',
            modifierType: 'Insight',
            value: intMod
          }));
        }
      }
    }).ApplyEffect(character);

    character.Special.applyEffect(new DescriptionEffect({
      status: 'Weapon Aptitude',
      description: 'Qualify for Fighter-only feats as a Fighter of level (Warblade level - 2), and reassign weapon-specific feats with 1 hour of practice.'
    }));

    if (level >= 2) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Uncanny Dodge',
        description: 'Retain Dexterity bonus to AC even if caught flat-footed or struck by an invisible attacker.'
      }));
    }
    if (level >= 3) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Battle Ardor',
        description: 'Gain an insight bonus equal to your Intelligence bonus on rolls made to confirm critical hits.'
      }));
    }
    if (level >= 6) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Improved Uncanny Dodge',
        description: 'Cannot be flanked except by a rogue of at least four levels higher.'
      }));
    }
    if (level >= 7) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Battle Cunning',
        description: 'Gain an insight bonus equal to your Intelligence bonus on melee damage rolls against flat-footed or flanked opponents.'
      }));
    }
    if (level >= 11) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Battle Skill',
        description: 'Gain an insight bonus equal to your Intelligence bonus on opposed checks made to resist bull rush, disarm, feint, overrun, sunder, or trip.'
      }));
    }
    if (level >= 15) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Battle Mastery',
        description: 'Gain an insight bonus equal to your Intelligence bonus on melee attack and damage rolls made whenever you make an attack of opportunity.'
      }));
    }
    if (level >= 20) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Stance Mastery',
        description: 'You can have two stances active simultaneously.'
      }));
    }

    // Tome of Battle Table 1-3: Warblade maneuvers readied
    const maxReadied = level >= 20 ? 7 : level >= 15 ? 6 : level >= 10 ? 5 : level >= 4 ? 4 : 3;
    character.maneuverLimits = { maxReadied };

    character.manipulationCallbacks.OnStartCombat.push((char, helpers) => {
      const updates: Record<string, { isReadied: boolean; isAvailable: boolean; isExpended: boolean }> = {};
      (char.maneuvers || []).forEach(m => {
        if (m.isReadied) {
          updates[m.name] = { isReadied: true, isAvailable: true, isExpended: false };
        }
      });
      if (Object.keys(updates).length > 0) {
        helpers.updateManeuverStates(updates);
      }
    });

    character.manipulationCallbacks.OnEndCombat.push((char, helpers) => {
      const updates: Record<string, { isReadied: boolean; isAvailable: boolean; isExpended: boolean }> = {};
      (char.maneuvers || []).forEach(m => {
        if (m.isAvailable || m.isExpended) {
          updates[m.name] = { isReadied: m.isReadied, isAvailable: false, isExpended: false };
        }
      });
      if (Object.keys(updates).length > 0) {
        helpers.updateManeuverStates(updates);
      }
    });
  }
});

ClassesData.set('Warblade', Warblade);
