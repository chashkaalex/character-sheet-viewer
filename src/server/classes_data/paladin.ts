import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory } from '../character/state/effects';
import { ParsePreparedSlotsDivine } from '../character/parsers/prepared_spells';
import { ExtractAndValidateSpell } from '../character/spells';
import { KnownSpellEntry } from '../character/common_types';
import { registerActions } from '../character/actions/actions_effects';

export const Paladin: ClassData = createClassData({
  name: 'Paladin',
  HD: '1d10',
  skillPointsPerLevel: 2,
  skills: [
    'Concentration',
    'Craft',
    'Diplomacy',
    'Handle Animal',
    'Heal',
    'Knowledge (nobility and royalty)',
    'Knowledge (religion)',
    'Profession',
    'Ride',
    'Sense Motive'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Aura of Good',
    'Detect Evil',
    'Smite Evil',
    'Divine Grace',
    'Lay on Hands',
    'Aura of Courage',
    'Divine Health',
    'Turn Undead',
    'Special Mount',
    'Remove Disease',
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
    const level = character.GetClassLevel('Paladin');
    if (level <= 0) return;

    const smiteUses = 1 + Math.floor(level / 5);
    character.Special.applyEffect(new DescriptionEffect({
      status: 'Smite Evil',
      description: `${smiteUses}/day add Charisma bonus (if any) to attack roll and +${level} damage on one melee attack against an evil foe.`
    }));
    if (!character.actions.includes('Smite Evil')) {
      character.actions.push('Smite Evil');
    }

    if (level >= 2) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Divine Grace',
        description: 'Gain a bonus equal to your Charisma bonus (if any) on all saving throws.'
      }));
      for (const save of ['Fort', 'Ref', 'Will'] as const) {
        EffectFactory({
          status: 'Divine Grace',
          property: save,
          modifierType: 'Generic',
          valueResolver: (char: Readonly<ICharacter>) => Math.max(0, char.abilities.Cha?.modifier || 0)
        }).ApplyEffect(character);
      }

      character.Special.applyEffect(new DescriptionEffect({
        status: 'Lay on Hands',
        description: `Heal up to Paladin level (${level}) × Charisma bonus hit points per day by touch.`
      }));
    }

    if (level >= 3) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Aura of Courage',
        description: 'Immune to fear (magical or otherwise). Allies within 10 feet gain a +4 morale bonus on saving throws against fear effects.'
      }));
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Divine Health',
        description: 'Immunity to all diseases, including supernatural and magical diseases.'
      }));
    }

    if (level >= 4) {
      if (!character.actions.includes('Turn Undead')) {
        character.actions.push('Turn Undead');
      }
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Turn Undead',
        description: `Turn undead as a Cleric of level ${level - 3} (3 + Cha modifier times/day).`
      }));
    }

    if (level >= 5) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Special Mount',
        description: 'Call an unusually intelligent, strong, and loyal steed to serve you in your crusade against evil.'
      }));
    }
  },

  spellCastingData: {
    casterClass: 'Paladin',
    type: 'Divine',
    preparation: 'In Advance',
    bonusSpellAbility: 'Wis',
    GetCasterLevelAddition: (level: number) => (level >= 4 ? Math.floor(level / 2) : 0),
    // PHB Table 3-12: -1 = locked (—), 0 = unlocked with bonus spells only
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
        'Bless', 'Bless Water', 'Bless Weapon', 'Create Water', 'Cure Light Wounds',
        'Detect Poison', 'Detect Undead', 'Divine Favor', 'Endure Elements',
        'Magic Weapon', 'Protection from Chaos', 'Protection from Evil',
        'Read Magic', 'Resistance', 'Restoration, Lesser', 'Lesser Restoration', 'Virtue'
      ],
      2: [
        'Bull\'s Strength', 'Delay Poison', 'Eagle\'s Splendor', 'Owl\'s Wisdom',
        'Remove Paralysis', 'Resist Energy', 'Shield Other', 'Undetectable Alignment', 'Zone of Truth'
      ],
      3: [
        'Cure Moderate Wounds', 'Daylight', 'Discern Lies', 'Dispel Magic',
        'Heal Mount', 'Magic Circle against Chaos', 'Magic Circle against Evil',
        'Magic Weapon, Greater', 'Prayer', 'Remove Blindness/Deafness', 'Remove Curse'
      ],
      4: [
        'Break Enchantment', 'Cure Serious Wounds', 'Death Ward', 'Dispel Chaos',
        'Dispel Evil', 'Holy Sword', 'Mark of Justice', 'Neutralize Poison', 'Restoration'
      ]
    },
    getKnownSpells(_character: Readonly<ICharacter>, maxLevel: number, domains?: string[]) {
      const knownSpells: Record<string, KnownSpellEntry[]> = {};
      for (let level = 1; level <= maxLevel; level++) {
        const levelName = String(level);
        knownSpells[levelName] = ((this.spells as any)[level] || []).map((spellName: string) => {
          const { extractedName, isValid } = ExtractAndValidateSpell('Paladin', level, levelName, spellName, domains || []);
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
      return adapter.ReplenishPreparedSpells(docId, 'Paladin');
    }
  }
});

registerActions({
  'Smite Evil': {
    statusName: 'Smite Evil',
    category: 'class',
    actionType: 'free',
    calculateDuration: (_character) => 1,
    maxDailyUsesResolver: (character: ICharacter) => {
      const palLevel = character.GetClassLevel('Paladin');
      return Math.max(1, 1 + Math.floor(palLevel / 5));
    },
    effects: [
      {
        status: 'Smite Evil',
        property: 'meleeAttackBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => Math.max(0, character.abilities.Cha?.modifier || 0)
      },
      {
        status: 'Smite Evil',
        property: 'meleeDamageBonus',
        modifierType: 'Generic',
        valueResolver: (character: Readonly<ICharacter>) => character.GetClassLevel('Paladin')
      }
    ]
  }
});

ClassesData.set('Paladin', Paladin);
