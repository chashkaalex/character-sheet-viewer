import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory, StaticPropertyEffect } from '../character/state/effects';
import { Armor } from '../character/gear/items/items';

export const Swordsage: ClassData = createClassData({
  name: 'Swordsage',
  HD: '1d8',
  skillPointsPerLevel: 6,
  skills: [
    'Balance',
    'Climb',
    'Concentration',
    'Craft',
    'Heal',
    'Hide',
    'Intimidate',
    'Jump',
    'Knowledge (history)',
    'Knowledge (local)',
    'Knowledge (nature)',
    'Knowledge (nobility and royalty)',
    'Listen',
    'Martial Lore',
    'Move Silently',
    'Profession',
    'Ride',
    'Sense Motive',
    'Swim',
    'Tumble'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Quick to Act',
    'Discipline Focus',
    'AC Bonus',
    'Sense Magic',
    'Evasion',
    'Improved Evasion',
    'Dual Boost',
    'Maneuvers Known',
    'Weapon Proficiency',
    'Armor Proficiency'
  ],

  levelTable: [
    /*level: 0*/ { bab: 0, Fort: 0, Ref: 0, Will: 0 },
    /*level: 1*/ { bab: 0, Fort: 0, Ref: 2, Will: 2 },
    /*level: 2*/ { bab: 1, Fort: 0, Ref: 3, Will: 3 },
    /*level: 3*/ { bab: 2, Fort: 1, Ref: 3, Will: 3 },
    /*level: 4*/ { bab: 3, Fort: 1, Ref: 4, Will: 4 },
    /*level: 5*/ { bab: 3, Fort: 1, Ref: 4, Will: 4 },
    /*level: 6*/ { bab: 4, Fort: 2, Ref: 5, Will: 5 },
    /*level: 7*/ { bab: 5, Fort: 2, Ref: 5, Will: 5 },
    /*level: 8*/ { bab: 6, Fort: 2, Ref: 6, Will: 6 },
    /*level: 9*/ { bab: 6, Fort: 3, Ref: 6, Will: 6 },
    /*level: 10*/{ bab: 7, Fort: 3, Ref: 7, Will: 7 },
    /*level: 11*/{ bab: 8, Fort: 3, Ref: 7, Will: 7 },
    /*level: 12*/{ bab: 9, Fort: 4, Ref: 8, Will: 8 },
    /*level: 13*/{ bab: 9, Fort: 4, Ref: 8, Will: 8 },
    /*level: 14*/{ bab: 10, Fort: 4, Ref: 9, Will: 9 },
    /*level: 15*/{ bab: 11, Fort: 5, Ref: 9, Will: 9 },
    /*level: 16*/{ bab: 12, Fort: 5, Ref: 10, Will: 10 },
    /*level: 17*/{ bab: 12, Fort: 5, Ref: 10, Will: 10 },
    /*level: 18*/{ bab: 13, Fort: 6, Ref: 11, Will: 11 },
    /*level: 19*/{ bab: 14, Fort: 6, Ref: 11, Will: 11 },
    /*level: 20*/{ bab: 15, Fort: 6, Ref: 12, Will: 12 }
  ],

  AddSpecialProps(character: ICharacter) {
    const level = character.GetClassLevel('Swordsage');
    if (level <= 0) return;

    // Quick to Act: +1 Init at lvl 1, +2 at 5, +3 at 10, +4 at 15, +5 at 20 (ToB p. 16)
    const quickToAct = 1 + Math.floor(level / 5);
    character.Special.applyEffect(new DescriptionEffect({
      status: 'Quick to Act',
      description: `+${quickToAct} bonus on initiative checks.`
    }));
    EffectFactory({
      status: 'Quick to Act',
      property: 'InitiativeBonus',
      modifierType: 'Generic',
      value: quickToAct
    }).ApplyEffect(character);

    character.Special.applyEffect(new DescriptionEffect({
      status: 'Discipline Focus',
      description: 'Gain Weapon Focus with your chosen discipline\'s associated weapons (and Insightful Strike / Defensive Stance at higher levels).'
    }));

    // AC Bonus (lvl 2+): add Wis bonus to AC when wearing Light armor or no armor and carrying no shield (ToB p. 16)
    if (level >= 2) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'AC Bonus',
        description: 'Add your Wisdom bonus (if any) to Armor Class when wearing light armor or no armor and unencumbered.'
      }));
      EffectFactory({
        status: 'Swordsage AC Bonus',
        property: 'Battle Gear',
        callback: (char: ICharacter) => {
          const wearsDisqualifyingArmor = (char.battleGear || []).some(
            item => item instanceof Armor && item.isEquipped !== false && (item.armorType === 'Medium' || item.armorType === 'Heavy' || item.armorType === 'Shield')
          );
          if (!wearsDisqualifyingArmor) {
            const wisMod = Math.max(0, char.abilities.Wis?.modifier || 0);
            if (wisMod > 0) {
              char.ac.applyEffect(new StaticPropertyEffect({
                status: 'Swordsage AC Bonus',
                property: 'ac',
                modifierType: 'Generic',
                value: wisMod
              }));
            }
          }
        }
      }).ApplyEffect(character);
    }

    if (level >= 7) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Sense Magic',
        description: 'Spend 10 minutes studying a weapon or armor to identify its magical properties as if using the identify spell.'
      }));
    }

    if (level >= 9) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Evasion',
        description: 'On a successful Reflex save against an attack that normally deals half damage, take no damage instead.'
      }));
    }

    if (level >= 17) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Improved Evasion',
        description: 'Take only half damage even on a failed Reflex save.'
      }));
    }

    if (level >= 20) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Dual Boost',
        description: '3/day use two boost maneuvers simultaneously with a single swift action.'
      }));
    }

    // Tome of Battle Table 1-2: Swordsage maneuvers readied
    const maxReadied = level >= 20 ? 12 : level >= 18 ? 11 : level >= 16 ? 10 : level >= 14 ? 9 : level >= 12 ? 8 : level >= 10 ? 7 : level >= 6 ? 6 : level >= 4 ? 5 : 4;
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

ClassesData.set('Swordsage', Swordsage);
