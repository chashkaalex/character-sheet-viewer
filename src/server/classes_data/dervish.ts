import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory } from '../character/state/effects';
import { Armor } from '../character/gear/items/items';
import { ARMOR_CLASS_HOOKS } from '../character/properties/armorClass';
import { WEAPON_HOOKS } from '../character/gear/weapons/weapons';
import { registerActions } from '../character/actions/actions_effects';

export function isDervishUnencumberedByArmor(character: Readonly<ICharacter>): boolean {
  return !(character.battleGear || []).some(
    item =>
      item instanceof Armor &&
      item.isEquipped &&
      (item.armorType === 'Medium' || item.armorType === 'Heavy' || item.armorType === 'Shield')
  );
}

/**
 * Dervish Prestige Class (Complete Warrior, pp. 25-28).
 */
export const Dervish: ClassData = createClassData({
  name: 'Dervish',
  HD: '1d10',
  skillPointsPerLevel: 4,
  skills: [
    'Balance',
    'Craft',
    'Escape Artist',
    'Jump',
    'Listen',
    'Perform',
    'Perform (Dance)',
    'Profession',
    'Swim',
    'Tumble'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'AC Bonus',
    'Dervish AC Bonus',
    'Dervish Dance',
    'Movement Mastery',
    'Slashing Blades',
    'Fast Movement',
    'Spring Attack',
    'Dance of Death',
    'Improved Reaction',
    'Elaborate Parry',
    'Tireless Dance',
    'A Thousand Cuts'
  ],

  levelTable: [
    /*level: 0*/ { bab: 0, Fort: 0, Ref: 0, Will: 0 },
    /*level: 1*/ { bab: 1, Fort: 0, Ref: 2, Will: 2 },
    /*level: 2*/ { bab: 2, Fort: 0, Ref: 3, Will: 3 },
    /*level: 3*/ { bab: 3, Fort: 1, Ref: 3, Will: 3 },
    /*level: 4*/ { bab: 4, Fort: 1, Ref: 4, Will: 4 },
    /*level: 5*/ { bab: 5, Fort: 1, Ref: 4, Will: 4 },
    /*level: 6*/ { bab: 6, Fort: 2, Ref: 5, Will: 5 },
    /*level: 7*/ { bab: 7, Fort: 2, Ref: 5, Will: 5 },
    /*level: 8*/ { bab: 8, Fort: 2, Ref: 6, Will: 6 },
    /*level: 9*/ { bab: 9, Fort: 3, Ref: 6, Will: 6 },
    /*level: 10*/{ bab: 10, Fort: 3, Ref: 7, Will: 7 }
  ],

  AddSpecialProps(character: ICharacter) {
    const level = character.GetClassLevel('Dervish');
    if (level <= 0) return;

    // Lv 1+: AC Bonus (+1 at Lv 1, +2 at Lv 5, +3 at Lv 9) — applies to Touch & Flat-Footed when in light/no armor & no shield
    const acBonus = level >= 9 ? 3 : level >= 5 ? 2 : 1;
    character.Special.applyEffect(new DescriptionEffect({
      status: `Dervish AC Bonus (+${acBonus})`,
      description: `Gain a +${acBonus} bonus to AC (applies to touch and flat-footed AC) while wearing light or no armor and not carrying a shield.`
    }));
    character.hooks.acquire(ARMOR_CLASS_HOOKS).bookBaseAcBonus(
      acBonus,
      () => isDervishUnencumberedByArmor(character)
    );

    // Lv 1+: Slashing Blades (scimitars treated as light weapons for Weapon Finesse and TWF)
    character.Special.applyEffect(new DescriptionEffect({
      status: 'Slashing Blades',
      description: 'Treats a scimitar (including Great Scimitar) as a light weapon for all purposes, including Weapon Finesse and Two-Weapon Fighting.'
    }));
    character.hooks.acquire(WEAPON_HOOKS).treatAsLight(
      w => w.baseName === 'Scimitar' || w.baseName === 'Great Scimitar',
      'Slashing Blades',
      () => isDervishUnencumberedByArmor(character)
    );

    // Lv 1+: Dervish Dance (ceil(level/2)/day, +floor((level+1)/2) attack & damage with slashing weapons)
    const danceUses = Math.ceil(level / 2);
    const danceBonus = Math.floor((level + 1) / 2);
    character.Special.applyEffect(new DescriptionEffect({
      status: `Dervish Dance (${danceUses}/day)`,
      description: `Gain +${danceBonus} on attack and damage rolls with slashing weapons for up to 1 round per 2 ranks in Perform (Dance).`
    }));
    if (!character.actions.includes('Dervish Dance')) {
      character.actions.push('Dervish Dance');
    }

    // Lv 2+: Fast Movement (+5 ft at Lv 2, +10 ft at Lv 5, +15 ft at Lv 8 when in light/no armor & no shield)
    if (level >= 2) {
      const speedBonus = level >= 8 ? 15 : level >= 5 ? 10 : 5;
      character.Special.applyEffect(new DescriptionEffect({
        status: `Fast Movement (+${speedBonus} ft.)`,
        description: `Base land speed increases by +${speedBonus} ft. while wearing light or no armor and not carrying a shield.`
      }));
      EffectFactory({
        status: 'Dervish Fast Movement',
        property: 'speed',
        modifierType: 'Generic',
        valueResolver: (char: Readonly<ICharacter>) => (isDervishUnencumberedByArmor(char) ? speedBonus : 0)
      }).ApplyEffect(character);
    }

    // Lv 4+: Improved Reaction (+2 bonus on Initiative checks)
    if (level >= 4) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Improved Reaction (+2)',
        description: 'Gain a +2 bonus on Initiative checks.'
      }));
      EffectFactory({
        status: 'Improved Reaction',
        property: 'InitiativeBonus',
        modifierType: 'Generic',
        value: 2
      }).ApplyEffect(character);
    }

    // Lv 7+: Elaborate Parry (+4 additional Dodge AC when Fighting Defensively or Total Defense)
    if (level >= 7) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Elaborate Parry (+4 AC)',
        description: 'Gain an additional +4 dodge bonus to AC when fighting defensively or using total defense.'
      }));
      EffectFactory({
        status: 'Elaborate Parry',
        property: 'fightingDefensivelyAcBonus',
        modifierType: 'Generic',
        value: 4
      }).ApplyEffect(character);
      EffectFactory({
        status: 'Elaborate Parry',
        property: 'totalDefenseAcBonus',
        modifierType: 'Generic',
        value: 4
      }).ApplyEffect(character);
    }
  }
});

registerActions({
  'Dervish Dance': {
    statusName: 'Dervish Dance',
    category: 'class',
    actionType: 'free',
    maxDailyUsesResolver: (character: ICharacter) =>
      Math.max(1, Math.ceil((character.GetClassLevel('Dervish') || 1) / 2)),
    calculateDuration: (character: ICharacter) => {
      const performDance = character.skills.find(
        s => /^perform\s*\(\s*dance\s*\)$/i.test(s.name) || s.name.toLowerCase() === 'perform'
      );
      return Math.max(1, Math.floor((performDance?.score ?? 2) / 2));
    },
    effects: [
      {
        status: 'Dervish Dance',
        property: 'meleeAttackBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) =>
          Math.floor(((character.GetClassLevel('Dervish') || 1) + 1) / 2)
      },
      {
        status: 'Dervish Dance',
        property: 'meleeDamageBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) =>
          Math.floor(((character.GetClassLevel('Dervish') || 1) + 1) / 2)
      }
    ]
  }
});

ClassesData.set('Dervish', Dervish);
