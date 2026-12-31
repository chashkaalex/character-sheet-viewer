import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory } from '../character/state/effects';
import { NumberAction, registerActions } from '../character/actions/actions_effects';

export const Crusader: ClassData = createClassData({
  name: 'Crusader',
  HD: '1d10',
  skillPointsPerLevel: 4,
  skills: [
    'Balance',
    'Concentration',
    'Craft',
    'Diplomacy',
    'Intimidate',
    'Jump',
    'Knowledge (history)',
    'Knowledge (religion)',
    'Martial Lore',
    'Ride'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Furious Counterstrike',
    'Steely Resolve',
    'Indomitable Soul',
    'Zealous Surge',
    'Smite',
    'Die Hard',
    'Mettle',
    'Immortal Fortitude',
    'Weapon Proficiency',
    'Armor Proficiency',
    'Shield Proficiency',
    'Maneuvers Known'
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
    const level = character.GetClassLevel('Crusader');
    if (level <= 0) return;

    const steelyResolveMax = (Math.floor(level / 4) + 1) * 5;
    character.Special.applyEffect(new DescriptionEffect({
      status: 'Steely Resolve',
      description: `Delayed damage pool up to ${steelyResolveMax} points; empties at the end of your next turn.`
    }));

    character.Special.applyEffect(new DescriptionEffect({
      status: 'Furious Counterstrike',
      description: 'Gain +1 bonus on attack and weapon damage rolls for every 5 points in your delayed damage pool (minimum +1 if pool >= 1).'
    }));
    if (!character.actions.includes('Furious Counterstrike')) {
      character.actions.push('Furious Counterstrike');
    }

    if (level >= 2) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Indomitable Soul',
        description: 'Add Charisma bonus (if any) as a bonus on Will saving throws (does not stack with Paladin Divine Grace).'
      }));
      EffectFactory({
        status: 'Indomitable Soul',
        property: 'Will',
        modifierType: 'Generic',
        valueResolver: (char: Readonly<ICharacter>) => Math.max(0, char.abilities.Cha?.modifier || 0)
      }).ApplyEffect(character);
    }

    if (level >= 3) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Zealous Surge',
        description: 'Once per day, you can reroll a saving throw that you have just failed. You must take the new result.'
      }));
    }

    if (level >= 6) {
      const usesPerDay = level >= 18 ? 2 : 1;
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Smite',
        description: `${usesPerDay}/day add Charisma bonus (if any) to attack roll and +${level} to damage on one melee attack.`
      }));
      if (!character.actions.includes('Smite')) {
        character.actions.push('Smite');
      }
    }

    // Tome of Battle Table 1-1: Crusader maneuvers readied & initially granted
    const maxReadied = level >= 20 ? 7 : level >= 10 ? 6 : 5;
    const baseInitialGranted = level >= 20 ? 4 : level >= 10 ? 3 : 2;
    character.maneuverLimits = {
      maxReadied,
      initialGranted: baseInitialGranted
    };

    // Extra Granted Maneuver feat (+1 initially granted maneuver, ToB p. 30)
    EffectFactory({
      status: 'Crusader Granted Maneuver Count',
      property: 'Feats',
      callback: (char: ICharacter) => {
        if (char.maneuverLimits && char.HasFeat('Extra Granted Maneuver')) {
          char.maneuverLimits.initialGranted = baseInitialGranted + 1;
        }
      }
    }).ApplyEffect(character);

    const drawFreshHand = (char: ICharacter, helpers: any, reasonLabel: string) => {
      const readied = (char.maneuvers || []).filter(m => m.isReadied);
      if (readied.length === 0) {
        helpers.appendMessage('No readied maneuvers selected. Mark maneuvers as Readied before starting combat.');
        return;
      }
      const grantCount = Math.min(char.maneuverLimits?.initialGranted || baseInitialGranted, readied.length);
      const pool = [...readied];
      const drawnNames: string[] = [];
      const rollDetails: string[] = [];

      for (let i = 0; i < grantCount; i++) {
        const roll = helpers.rollDie(pool.length, `${reasonLabel} (${i + 1}/${grantCount})`);
        const idx = Math.max(0, Math.min(pool.length - 1, roll.result - 1));
        const chosen = pool.splice(idx, 1)[0];
        drawnNames.push(chosen.name);
        rollDetails.push(`${chosen.name} (${roll.detail})`);
      }

      const drawnSet = new Set(drawnNames.map(n => n.toLowerCase()));
      const updates: Record<string, { isReadied: boolean; isAvailable: boolean; isExpended: boolean }> = {};
      readied.forEach(m => {
        updates[m.name] = {
          isReadied: true,
          isAvailable: drawnSet.has(m.name.toLowerCase()),
          isExpended: false
        };
      });
      helpers.updateManeuverStates(updates);
      helpers.appendMessage(`${reasonLabel}: Granted ${rollDetails.join(', ')}.`);
    };

    character.manipulationCallbacks.OnStartCombat.push((char, helpers) => {
      drawFreshHand(char, helpers, 'Crusader Encounter Draw');
    });

    character.manipulationCallbacks.OnRecoverManeuvers.push((char, helpers) => {
      drawFreshHand(char, helpers, 'Crusader Recovery');
    });

    character.manipulationCallbacks.OnRoundElapsed.push((char, roundsElapsed, helpers) => {
      const maneuvers = (char.maneuvers || []).map(m => ({ ...m }));
      const readied = maneuvers.filter(m => m.isReadied);
      const inActiveCycle = readied.some(m => m.isAvailable || m.isExpended);
      if (!inActiveCycle || roundsElapsed <= 0) return;

      const steps = Math.min(roundsElapsed, readied.length + 1);
      for (let step = 0; step < steps; step++) {
        const withheld = readied.filter(m => !m.isAvailable && !m.isExpended);
        if (withheld.length > 0) {
          const roll = helpers.rollDie(withheld.length, 'Crusader New Round Maneuver');
          const idx = Math.max(0, Math.min(withheld.length - 1, roll.result - 1));
          const chosen = withheld[idx];
          chosen.isAvailable = true;
          helpers.updateManeuverStates({
            [chosen.name]: { isReadied: true, isAvailable: true, isExpended: false }
          });
          helpers.appendMessage(`Granted maneuver: ${chosen.name} (${roll.detail}).`);
        } else {
          // All readied maneuvers were granted -> Crusader auto-recovery cycle (ToB p. 10)
          drawFreshHand(char, helpers, 'Crusader Auto-Recovery');
          break;
        }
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

registerActions({
  'Furious Counterstrike': new NumberAction(
    'Furious Counterstrike',
    (_character) => 1,
    (character) => {
      const level = character.GetClassLevel('Crusader');
      return level > 0 ? (Math.floor(level / 4) + 1) * 5 : 5;
    },
    1,
    'Delayed damage pool:',
    'class'
  ),
  'Smite': {
    statusName: 'Smite',
    category: 'class',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    maxDailyUsesResolver: (character: ICharacter) => (character.GetClassLevel('Crusader') >= 18 ? 2 : 1),
    effects: [
      {
        status: 'Smite',
        property: 'meleeAttackBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => Math.max(0, character.abilities.Cha?.modifier || 0)
      },
      {
        status: 'Smite',
        property: 'meleeDamageBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => character.GetClassLevel('Crusader')
      }
    ]
  }
});

ClassesData.set('Crusader', Crusader);

