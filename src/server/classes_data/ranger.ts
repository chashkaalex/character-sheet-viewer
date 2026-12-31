import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory } from '../character/state/effects';
import { ParsePreparedSlotsDivine } from '../character/parsers/prepared_spells';
import { ExtractAndValidateSpell } from '../character/spells';
import { KnownSpellEntry } from '../character/common_types';
import { Armor } from '../character/gear/items/items';
import { TWF_HOOKS } from '../character/gear/weapons/twf';
import { FULL_ATTACK_HOOKS } from '../character/gear/weapons/full_attack';
import { registerActions } from '../character/actions/actions_effects';

export const Ranger: ClassData = createClassData({
  name: 'Ranger',
  HD: '1d8',
  skillPointsPerLevel: 6,
  skills: [
    'Climb',
    'Concentration',
    'Craft',
    'Handle Animal',
    'Heal',
    'Hide',
    'Jump',
    'Knowledge (dungeoneering)',
    'Knowledge (geography)',
    'Knowledge (nature)',
    'Listen',
    'Move Silently',
    'Profession',
    'Ride',
    'Search',
    'Spot',
    'Survival',
    'Swim',
    'Use Rope'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Favored Enemy',
    'Track',
    'Wild Empathy',
    'Combat Style',
    'Endurance',
    'Animal Companion',
    'Improved Combat Style',
    'Woodland Stride',
    'Swift Tracker',
    'Evasion',
    'Combat Style Mastery',
    'Camouflage',
    'Hide in Plain Sight',
    'Weapon Proficiency',
    'Armor Proficiency',
    'Shield Proficiency'
  ],

  levelTable: [
    /*level: 0*/ { bab: 0, Fort: 0, Ref: 0, Will: 0 },
    /*level: 1*/ { bab: 1, Fort: 2, Ref: 2, Will: 0 },
    /*level: 2*/ { bab: 2, Fort: 3, Ref: 3, Will: 0 },
    /*level: 3*/ { bab: 3, Fort: 3, Ref: 3, Will: 1 },
    /*level: 4*/ { bab: 4, Fort: 4, Ref: 4, Will: 1 },
    /*level: 5*/ { bab: 5, Fort: 4, Ref: 4, Will: 1 },
    /*level: 6*/ { bab: 6, Fort: 5, Ref: 5, Will: 2 },
    /*level: 7*/ { bab: 7, Fort: 5, Ref: 5, Will: 2 },
    /*level: 8*/ { bab: 8, Fort: 6, Ref: 6, Will: 2 },
    /*level: 9*/ { bab: 9, Fort: 6, Ref: 6, Will: 3 },
    /*level: 10*/{ bab: 10, Fort: 7, Ref: 7, Will: 3 },
    /*level: 11*/{ bab: 11, Fort: 7, Ref: 7, Will: 3 },
    /*level: 12*/{ bab: 12, Fort: 8, Ref: 8, Will: 4 },
    /*level: 13*/{ bab: 13, Fort: 8, Ref: 8, Will: 4 },
    /*level: 14*/{ bab: 14, Fort: 9, Ref: 9, Will: 4 },
    /*level: 15*/{ bab: 15, Fort: 9, Ref: 9, Will: 5 },
    /*level: 16*/{ bab: 16, Fort: 10, Ref: 10, Will: 5 },
    /*level: 17*/{ bab: 17, Fort: 10, Ref: 10, Will: 5 },
    /*level: 18*/{ bab: 18, Fort: 11, Ref: 11, Will: 6 },
    /*level: 19*/{ bab: 19, Fort: 11, Ref: 11, Will: 6 },
    /*level: 20*/{ bab: 20, Fort: 12, Ref: 12, Will: 6 }
  ],

  AddSpecialProps(character: ICharacter) {
    const level = character.GetClassLevel('Ranger');
    if (level <= 0) return;

    const favoredBonus = 2 * (1 + Math.floor(level / 5));
    character.Special.applyEffect(new DescriptionEffect({
      status: 'Favored Enemy',
      description: `Gain up to +${favoredBonus} bonus on Bluff, Listen, Sense Motive, Spot, Survival, and weapon damage rolls against favored enemies.`
    }));
    if (!character.actions.includes('Favored Enemy')) {
      character.actions.push('Favored Enemy');
    }

    character.Special.applyEffect(new DescriptionEffect({
      status: 'Wild Empathy',
      description: `Improve the attitude of an animal (1d20 + ${level} + Cha modifier).`
    }));

    const isRangerLightOrNoArmor = () =>
      !(character.battleGear || []).some(
        item => item instanceof Armor && item.isEquipped && (item.armorType === 'Medium' || item.armorType === 'Heavy')
      );

    if (level >= 2) {
      const specialLines = (character.sectionLines?.['Special Abilities'] || []).join(' ').toLowerCase();
      const isArchery = specialLines.includes('archery');
      if (isArchery) {
        character.hooks.acquire(FULL_ATTACK_HOOKS).bookExtraAttack({
          id: 'rapid_shot',
          penaltyLabel: 'Rapid Shot',
          extraAttackTooltip: 'Rapid Shot extra attack',
          rolzTag: 'Rapid Shot Attack',
          count: () => (isRangerLightOrNoArmor() ? 1 : 0),
          attackPenalty: () => (isRangerLightOrNoArmor() ? -2 : 0),
          exclusiveGroup: 'flurry_or_rapid',
          priority: 5,
          weaponPredicate: w => w.rangeType === 'Ranged'
        });
        if (level >= 6 && !character.actions.includes('Manyshot')) {
          character.actions.push('Manyshot');
        }
      } else {
        const twf = character.hooks.acquire(TWF_HOOKS);
        twf?.enableReducedPenalties('Ranger Combat Style', isRangerLightOrNoArmor);
        if (level >= 6) {
          twf?.grantOffHandIteratives(2, 'Ranger Improved Combat Style', isRangerLightOrNoArmor);
        }
        if (level >= 11) {
          twf?.grantOffHandIteratives(3, 'Ranger Combat Style Mastery', isRangerLightOrNoArmor);
        }
      }
    }

    // Grant virtual bonus feats onto character.feats list once both Feats and Items are booked
    EffectFactory({
      status: 'Ranger Bonus Feats',
      property: 'FeatsAndItems',
      callback: (char: ICharacter) => {
        const grantVirtualFeat = (featName: string, desc: string) => {
          if (!char.HasFeat(featName)) {
            char.feats.push([{ status: featName, description: desc }]);
          }
        };

        // Level 1: Track
        grantVirtualFeat('Track', 'Ranger bonus feat: Track.');

        // Level 3: Endurance
        if (level >= 3) {
          grantVirtualFeat('Endurance', 'Ranger bonus feat: Endurance.');
        }

        // Combat Style (PHB p. 47): active only when wearing Light armor or no armor
        if (isRangerLightOrNoArmor() && level >= 2) {
          const specialLines = (char.sectionLines?.['Special Abilities'] || []).join(' ').toLowerCase();
          const isArchery = specialLines.includes('archery');
          if (isArchery) {
            grantVirtualFeat('Rapid Shot', 'Ranger Combat Style (Archery) virtual feat.');
            if (level >= 6) grantVirtualFeat('Manyshot', 'Ranger Improved Combat Style (Archery) virtual feat.');
            if (level >= 11) grantVirtualFeat('Improved Precise Shot', 'Ranger Combat Style Mastery (Archery) virtual feat.');
          } else {
            grantVirtualFeat('Two-Weapon Fighting', 'Ranger Combat Style (Two-Weapon Combat) virtual feat.');
            if (level >= 6) grantVirtualFeat('Improved Two-Weapon Fighting', 'Ranger Improved Combat Style (Two-Weapon Combat) virtual feat.');
            if (level >= 11) grantVirtualFeat('Greater Two-Weapon Fighting', 'Ranger Combat Style Mastery (Two-Weapon Combat) virtual feat.');
          }
        }
      }
    }).ApplyEffect(character);

    if (level >= 4) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Animal Companion',
        description: `Animal companion as a Druid of level ${Math.floor(level / 2)}.`
      }));
    }
    if (level >= 7) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Woodland Stride',
        description: 'Move through natural thorns, briars, overgrown areas, and similar terrain at normal speed without taking damage.'
      }));
    }
    if (level >= 8) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Swift Tracker',
        description: 'Move at normal speed while following tracks without taking the normal -5 penalty.'
      }));
    }
    if (level >= 9) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Evasion',
        description: 'On a successful Reflex save against an attack that normally deals half damage, take no damage instead.'
      }));
    }
    if (level >= 13) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Camouflage',
        description: 'Use the Hide skill in any sort of natural terrain, even if the terrain doesn\'t grant cover or concealment.'
      }));
    }
    if (level >= 17) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Hide in Plain Sight',
        description: 'While in any sort of natural terrain, use the Hide skill even while being observed.'
      }));
    }
  },

  spellCastingData: {
    casterClass: 'Ranger',
    type: 'Divine',
    preparation: 'In Advance',
    bonusSpellAbility: 'Wis',
    GetCasterLevelAddition: (level: number) => (level >= 4 ? Math.floor(level / 2) : 0),
    // PHB Table 3-13: -1 = locked (—), 0 = unlocked with bonus spells only
    spellSlots: [
      /* 0 */ [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
      /* 1 */ [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
      /* 2 */ [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
      /* 3 */ [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
      /* 4 */ [-1,  0, -1, -1, -1, -1, -1, -1, -1, -1],
      /* 5 */ [-1,  0, -1, -1, -1, -1, -1, -1, -1, -1],
      /* 6 */ [-1,  1, -1, -1, -1, -1, -1, -1, -1, -1],
      /* 7 */ [-1,  1, -1, -1, -1, -1, -1, -1, -1, -1],
      /* 8 */ [-1,  1,  0, -1, -1, -1, -1, -1, -1, -1],
      /* 9 */ [-1,  1,  0, -1, -1, -1, -1, -1, -1, -1],
      /*10 */ [-1,  1,  1, -1, -1, -1, -1, -1, -1, -1],
      /*11 */ [-1,  1,  1,  0, -1, -1, -1, -1, -1, -1],
      /*12 */ [-1,  1,  1,  1, -1, -1, -1, -1, -1, -1],
      /*13 */ [-1,  1,  1,  1, -1, -1, -1, -1, -1, -1],
      /*14 */ [-1,  2,  1,  1,  0, -1, -1, -1, -1, -1],
      /*15 */ [-1,  2,  1,  1,  1, -1, -1, -1, -1, -1],
      /*16 */ [-1,  2,  2,  1,  1, -1, -1, -1, -1, -1],
      /*17 */ [-1,  2,  2,  2,  1, -1, -1, -1, -1, -1],
      /*18 */ [-1,  3,  2,  2,  1, -1, -1, -1, -1, -1],
      /*19 */ [-1,  3,  3,  3,  2, -1, -1, -1, -1, -1],
      /*20 */ [-1,  3,  3,  3,  3, -1, -1, -1, -1, -1]
    ],
    spells: {
      1: [
        'Alarm', 'Animal Messenger', 'Calm Animals', 'Charm Animal', 'Delay Poison',
        'Detect Animals or Plants', 'Detect Poison', 'Detect Snares and Pits', 'Endure Elements',
        'Entangle', 'Hide from Animals', 'Jump', 'Longstrider', 'Magic Fang',
        'Pass without Trace', 'Read Magic', 'Resist Energy', 'Speak with Animals',
        'Summon Nature\'s Ally I'
      ],
      2: [
        'Barkskin', 'Bear\'s Endurance', 'Cat\'s Grace', 'Cure Light Wounds',
        'Hold Animal', 'Owl\'s Wisdom', 'Protection from Energy', 'Snare',
        'Speak with Plants', 'Spike Growth', 'Summon Nature\'s Ally II', 'Wind Wall'
      ],
      3: [
        'Command Plants', 'Cure Moderate Wounds', 'Darkvision', 'Diminish Plants',
        'Magic Fang, Greater', 'Neutralize Poison', 'Plant Growth', 'Reduce Animal',
        'Remove Disease', 'Repel Vermin', 'Summon Nature\'s Ally III', 'Tree Shape', 'Water Walk'
      ],
      4: [
        'Animal Growth', 'Commune with Nature', 'Cure Serious Wounds', 'Freedom of Movement',
        'Nondetection', 'Summon Nature\'s Ally IV', 'Tree Stride'
      ]
    },
    getKnownSpells(_character: Readonly<ICharacter>, maxLevel: number, domains?: string[]) {
      const knownSpells: Record<string, KnownSpellEntry[]> = {};
      for (let level = 1; level <= maxLevel; level++) {
        const levelName = String(level);
        knownSpells[levelName] = ((this.spells as any)[level] || []).map((spellName: string) => {
          const { extractedName, isValid } = ExtractAndValidateSpell('Ranger', level, levelName, spellName, domains || []);
          return { spellName: extractedName, isValid };
        });
      }
      return knownSpells;
    },
    ParsePreparedSpellsMethod: ParsePreparedSlotsDivine,
    ConsumeSpellSlot: (docId: string, slotData: any, adapter: any) => {
      return adapter.MarkSpellAsCast(
        docId,
        slotData.casterClassName,
        slotData.spellLevel,
        slotData.slotIndex,
        slotData.spellName,
        false
      );
    },
    ReplenishSpellSlots: (docId: string, adapter: any) => {
      return adapter.ReplenishPreparedSpells(docId, 'Ranger');
    }
  }
});

registerActions({
  'Favored Enemy': {
    statusName: 'Favored Enemy',
    category: 'class',
    actionType: 'free',
    calculateDuration: (_character) => -1,
    effects: [
      {
        status: 'Favored Enemy',
        property: 'damageBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Bluff',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Listen',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Sense Motive',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Spot',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      },
      {
        status: 'Favored Enemy',
        property: 'Survival',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => 2 * (1 + Math.floor(character.GetClassLevel('Ranger') / 5))
      }
    ]
  }
});

ClassesData.set('Ranger', Ranger);
