import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory } from '../character/state/effects';
import { Armor } from '../character/gear/items/items';
import { WEAPON_HOOKS } from '../character/gear/weapons/weapons';
import { TouchAttackBonus } from '../character/property';

export function isWearingLightOrNoArmor(character: Readonly<ICharacter>): boolean {
  return !(character.battleGear || []).some(
    item =>
      item instanceof Armor &&
      item.isEquipped &&
      (item.armorType === 'Medium' || item.armorType === 'Heavy')
  );
}

/**
 * Swashbuckler (Complete Warrior, pp. 11-12).
 */
export const Swashbuckler: ClassData = createClassData({
  name: 'Swashbuckler',
  HD: '1d10',
  skillPointsPerLevel: 4,
  skills: [
    'Balance',
    'Bluff',
    'Climb',
    'Craft',
    'Diplomacy',
    'Escape Artist',
    'Jump',
    'Profession',
    'Sense Motive',
    'Swim',
    'Tumble',
    'Use Rope'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Weapon Finesse',
    'Grace',
    'Insightful Strike',
    'Dodge Bonus',
    'Acrobatic Charge',
    'Improved Flanking',
    'Lucky',
    'Acrobatic Skill Mastery',
    'Weakening Critical',
    'Slippery Mind',
    'Wounding Critical',
    'Weapon Proficiency',
    'Armor Proficiency'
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
    const level = character.GetClassLevel('Swashbuckler');
    if (level <= 0) return;

    // Level 1: Bonus feat Weapon Finesse
    character.hooks.acquire(WEAPON_HOOKS).allowAttackAbility(
      w => w.rangeType === 'Melee' && w.isFinessable,
      () => character.abilities.Dex,
      'Weapon Finesse'
    );
    if (character.meleeTouchAttack instanceof TouchAttackBonus && character.abilities.Dex) {
      character.meleeTouchAttack.allowAttackAbility(character.abilities.Dex);
    }
    EffectFactory({
      status: 'Swashbuckler Weapon Finesse',
      property: 'Feats',
      callback: (char: ICharacter) => {
        if (!char.HasFeat('Weapon Finesse')) {
          char.feats.push([{ status: 'Weapon Finesse', description: 'Swashbuckler 1st-level bonus feat: Weapon Finesse.' }]);
        }
      }
    }).ApplyEffect(character);

    // Level 2+: Grace (+1 Ref at Lv 2, +2 at Lv 11, +3 at Lv 20 in light or no armor)
    if (level >= 2) {
      const graceBonus = level >= 20 ? 3 : level >= 11 ? 2 : 1;
      character.Special.applyEffect(new DescriptionEffect({
        status: `Grace (+${graceBonus})`,
        description: `Gain a +${graceBonus} competence bonus on Reflex saves while wearing light or no armor.`
      }));
      EffectFactory({
        status: 'Grace (Swashbuckler)',
        property: 'Ref',
        modifierType: 'Competence',
        valueResolver: (char: Readonly<ICharacter>) => (isWearingLightOrNoArmor(char) ? graceBonus : 0)
      }).ApplyEffect(character);
    }

    // Level 3+: Insightful Strike (+Int modifier to damage with light/finessable weapons in light or no armor)
    if (level >= 3) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Insightful Strike (Swashbuckler)',
        description: 'Add Intelligence bonus (if any) to damage rolls with any light weapon or weapon usable with Weapon Finesse while wearing light or no armor (does not apply to creatures immune to critical hits).'
      }));
      character.hooks.acquire(WEAPON_HOOKS).bookDamageBonus(
        w => w.rangeType === 'Melee' && w.isFinessable,
        {
          status: 'Insightful Strike',
          modifierType: 'Generic',
          valueResolver: () =>
            isWearingLightOrNoArmor(character) && character.abilities.Int
              ? Math.max(0, character.abilities.Int.modifier)
              : 0
        }
      );
    }
  }
});

ClassesData.set('Swashbuckler', Swashbuckler);
