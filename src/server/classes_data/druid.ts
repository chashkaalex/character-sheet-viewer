import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory } from '../character/state/effects';
import { ParsePreparedSlotsDivine } from '../character/parsers/prepared_spells';
import { ExtractAndValidateSpell } from '../character/spells';
import { KnownSpellEntry } from '../character/common_types';
import { registerActions } from '../character/actions/actions_effects';

export const Druid: ClassData = createClassData({
  name: 'Druid',
  HD: '1d8',
  skillPointsPerLevel: 4,
  skills: [
    'Concentration',
    'Craft',
    'Diplomacy',
    'Handle Animal',
    'Heal',
    'Knowledge (nature)',
    'Listen',
    'Profession',
    'Ride',
    'Spellcraft',
    'Spot',
    'Survival',
    'Swim'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Animal Companion',
    'Nature Sense',
    'Wild Empathy',
    'Woodland Stride',
    'Trackless Step',
    'Resist Nature\'s Lure',
    'Wild Shape',
    'Venom Immunity',
    'A Thousand Faces',
    'Timeless Body',
    'Weapon Proficiency',
    'Armor Proficiency',
    'Shield Proficiency'
  ],

  levelTable: [
    /*level: 0*/ { bab: 0, Fort: 0, Ref: 0, Will: 0 },
    /*level: 1*/ { bab: 0, Fort: 2, Ref: 0, Will: 2 },
    /*level: 2*/ { bab: 1, Fort: 3, Ref: 0, Will: 3 },
    /*level: 3*/ { bab: 2, Fort: 3, Ref: 1, Will: 3 },
    /*level: 4*/ { bab: 3, Fort: 4, Ref: 1, Will: 4 },
    /*level: 5*/ { bab: 3, Fort: 4, Ref: 1, Will: 4 },
    /*level: 6*/ { bab: 4, Fort: 5, Ref: 2, Will: 5 },
    /*level: 7*/ { bab: 5, Fort: 5, Ref: 2, Will: 5 },
    /*level: 8*/ { bab: 6, Fort: 6, Ref: 2, Will: 6 },
    /*level: 9*/ { bab: 6, Fort: 6, Ref: 3, Will: 6 },
    /*level: 10*/{ bab: 7, Fort: 7, Ref: 3, Will: 7 },
    /*level: 11*/{ bab: 8, Fort: 7, Ref: 3, Will: 7 },
    /*level: 12*/{ bab: 9, Fort: 8, Ref: 4, Will: 8 },
    /*level: 13*/{ bab: 9, Fort: 8, Ref: 4, Will: 8 },
    /*level: 14*/{ bab: 10, Fort: 9, Ref: 4, Will: 9 },
    /*level: 15*/{ bab: 11, Fort: 9, Ref: 5, Will: 9 },
    /*level: 16*/{ bab: 12, Fort: 10, Ref: 5, Will: 10 },
    /*level: 17*/{ bab: 12, Fort: 10, Ref: 5, Will: 10 },
    /*level: 18*/{ bab: 13, Fort: 11, Ref: 6, Will: 11 },
    /*level: 19*/{ bab: 14, Fort: 11, Ref: 6, Will: 11 },
    /*level: 20*/{ bab: 15, Fort: 12, Ref: 6, Will: 12 }
  ],

  AddSpecialProps(character: ICharacter) {
    const level = character.GetClassLevel('Druid');
    if (level <= 0) return;

    // Nature Sense: +2 bonus on Knowledge (nature) and Survival checks (PHB p. 35)
    character.Special.applyEffect(new DescriptionEffect({
      status: 'Nature Sense',
      description: '+2 bonus on Knowledge (nature) and Survival checks.'
    }));
    EffectFactory({
      status: 'Nature Sense',
      property: 'Knowledge (nature)',
      modifierType: 'Generic',
      value: 2
    }).ApplyEffect(character);
    EffectFactory({
      status: 'Nature Sense',
      property: 'Survival',
      modifierType: 'Generic',
      value: 2
    }).ApplyEffect(character);

    character.Special.applyEffect(new DescriptionEffect({
      status: 'Animal Companion',
      description: `Loyal animal companion (effective Druid level ${level}).`
    }));

    character.Special.applyEffect(new DescriptionEffect({
      status: 'Wild Empathy',
      description: `Improve the attitude of an animal (1d20 + ${level} + Cha modifier).`
    }));

    if (level >= 2) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Woodland Stride',
        description: 'Move through natural thorns, briars, overgrown areas, and similar terrain at normal speed without taking damage.'
      }));
    }

    if (level >= 3) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Trackless Step',
        description: 'Leave no trail in natural surroundings and cannot be tracked.'
      }));
    }

    if (level >= 4) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Resist Nature\'s Lure',
        description: '+4 bonus on saving throws against the spell-like abilities of fey.'
      }));
    }

    if (level >= 5) {
      const wildShapeUses = level >= 18 ? 6 : level >= 14 ? 5 : level >= 10 ? 4 : level >= 7 ? 3 : level >= 6 ? 2 : 1;
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Wild Shape',
        description: `Transform into an animal (and later plant/elemental) form ${wildShapeUses}/day for ${level} hours.`
      }));
      if (!character.actions.includes('Wild Shape')) {
        character.actions.push('Wild Shape');
      }
    }

    if (level >= 9) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Venom Immunity',
        description: 'Immunity to all poisons.'
      }));
    }

    if (level >= 13) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'A Thousand Faces',
        description: 'Change appearance at will, as if using the disguise self spell.'
      }));
    }

    if (level >= 15) {
      character.Special.applyEffect(new DescriptionEffect({
        status: 'Timeless Body',
        description: 'No longer take ability score penalties for aging and cannot be magically aged.'
      }));
    }
  },

  spellCastingData: {
    casterClass: 'Druid',
    type: 'Divine',
    preparation: 'In Advance',
    bonusSpellAbility: 'Wis',
    // PHB Table 3-8: Druid Spells per Day (Levels 0-9)
    spellSlots: [
      /* 0 */ [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 1 */ [3, 1, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 2 */ [4, 2, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 3 */ [4, 2, 1, 0, 0, 0, 0, 0, 0, 0],
      /* 4 */ [5, 3, 2, 0, 0, 0, 0, 0, 0, 0],
      /* 5 */ [5, 3, 2, 1, 0, 0, 0, 0, 0, 0],
      /* 6 */ [5, 3, 3, 2, 0, 0, 0, 0, 0, 0],
      /* 7 */ [6, 4, 3, 2, 1, 0, 0, 0, 0, 0],
      /* 8 */ [6, 4, 3, 3, 2, 0, 0, 0, 0, 0],
      /* 9 */ [6, 4, 4, 3, 2, 1, 0, 0, 0, 0],
      /*10 */ [6, 4, 4, 3, 3, 2, 0, 0, 0, 0],
      /*11 */ [6, 5, 4, 4, 3, 2, 1, 0, 0, 0],
      /*12 */ [6, 5, 4, 4, 3, 3, 2, 0, 0, 0],
      /*13 */ [6, 5, 5, 4, 4, 3, 2, 1, 0, 0],
      /*14 */ [6, 5, 5, 4, 4, 3, 3, 2, 0, 0],
      /*15 */ [6, 5, 5, 5, 4, 4, 3, 2, 1, 0],
      /*16 */ [6, 5, 5, 5, 4, 4, 3, 3, 2, 0],
      /*17 */ [6, 5, 5, 5, 5, 4, 4, 3, 2, 1],
      /*18 */ [6, 5, 5, 5, 5, 4, 4, 3, 3, 2],
      /*19 */ [6, 5, 5, 5, 5, 5, 4, 4, 3, 3],
      /*20 */ [6, 5, 5, 5, 5, 5, 4, 4, 4, 4]
    ],
    spells: {
      0: [
        'Create Water', 'Cure Minor Wounds', 'Detect Magic', 'Detect Poison', 'Flare',
        'Guidance', 'Know Direction', 'Light', 'Mending', 'Purify Food and Drink',
        'Read Magic', 'Resistance', 'Virtue'
      ],
      1: [
        'Calm Animals', 'Charm Animal', 'Cure Light Wounds', 'Detect Animals or Plants',
        'Detect Snares and Pits', 'Endure Elements', 'Entangle', 'Faerie Fire', 'Goodberry',
        'Hide from Animals', 'Jump', 'Longstrider', 'Magic Fang', 'Magic Stone', 'Obscuring Mist',
        'Pass without Trace', 'Produce Flame', 'Shillelagh', 'Speak with Animals', 'Summon Nature\'s Ally I'
      ],
      2: [
        'Animal Messenger', 'Animal Trance', 'Barkskin', 'Bear\'s Endurance', 'Bull\'s Strength',
        'Cat\'s Grace', 'Chill Metal', 'Delay Poison', 'Fire Trap', 'Flame Blade', 'Flaming Sphere',
        'Fog Cloud', 'Gust of Wind', 'Heat Metal', 'Hold Animal', 'Owl\'s Wisdom', 'Reduce Animal',
        'Resist Energy', 'Restoration, Lesser', 'Lesser Restoration', 'Soften Earth and Stone',
        'Spider Climb', 'Summon Nature\'s Ally II', 'Summon Swarm', 'Tree Shape', 'Warp Wood', 'Wood Shape'
      ],
      3: [
        'Call Lightning', 'Contagion', 'Cure Moderate Wounds', 'Daylight', 'Diminish Plants',
        'Dominate Animal', 'Magic Fang, Greater', 'Meld into Stone', 'Neutralize Poison',
        'Plant Growth', 'Poison', 'Protection from Energy', 'Quench', 'Remove Disease',
        'Sleet Storm', 'Snare', 'Speak with Plants', 'Spike Growth', 'Stone Shape',
        'Summon Nature\'s Ally III', 'Water Breathing', 'Wind Wall'
      ],
      4: [
        'Air Walk', 'Antiplant Shell', 'Blight', 'Command Plants', 'Control Water',
        'Cure Serious Wounds', 'Dispel Magic', 'Flame Strike', 'Freedom of Movement',
        'Giant Vermin', 'Ice Storm', 'Reincarnate', 'Repel Vermin', 'Rusting Grasp',
        'Scrying', 'Spike Stones', 'Summon Nature\'s Ally IV'
      ],
      5: [
        'Animal Growth', 'Atonement', 'Awaken', 'Baleful Polymorph', 'Call Lightning Storm',
        'Commune with Nature', 'Control Winds', 'Cure Critical Wounds', 'Death Ward',
        'Hallow', 'Insect Plague', 'Stoneskin', 'Summon Nature\'s Ally V', 'Transmute Mud to Rock',
        'Transmute Rock to Mud', 'Tree Stride', 'Unhallow', 'Wall of Fire', 'Wall of Thorns'
      ],
      6: [
        'Antilife Shell', 'Bear\'s Endurance, Mass', 'Bull\'s Strength, Mass', 'Cat\'s Grace, Mass',
        'Cure Light Wounds, Mass', 'Dispel Magic, Greater', 'Find the Path', 'Fire Seeds',
        'Ironwood', 'Liveoak', 'Move Earth', 'Owl\'s Wisdom, Mass', 'Repel Wood', 'Spellstaff',
        'Stone Tell', 'Summon Nature\'s Ally VI', 'Transport via Plants', 'Wall of Stone'
      ],
      7: [
        'Animate Plants', 'Changestaff', 'Control Weather', 'Creeping Doom', 'Cure Moderate Wounds, Mass',
        'Fire Storm', 'Heal', 'Scrying, Greater', 'Summon Nature\'s Ally VII', 'Sunbeam',
        'Transmute Metal to Wood', 'True Seeing', 'Wind Walk'
      ],
      8: [
        'Animal Shapes', 'Control Plants', 'Cure Serious Wounds, Mass', 'Earthquake', 'Finger of Death',
        'Repel Metal or Stone', 'Reverse Gravity', 'Summon Nature\'s Ally VIII', 'Sunburst',
        'Whirlwind', 'Word of Recall'
      ],
      9: [
        'Antipathy', 'Cure Critical Wounds, Mass', 'Elemental Swarm', 'Foresight', 'Regenerate',
        'Shambler', 'Shapechange', 'Storm of Vengeance', 'Summon Nature\'s Ally IX', 'Sympathy'
      ]
    },
    getKnownSpells(_character: Readonly<ICharacter>, maxLevel: number, domains?: string[]) {
      const knownSpells: Record<string, KnownSpellEntry[]> = {};
      for (let level = 0; level <= maxLevel; level++) {
        const levelName = String(level);
        knownSpells[levelName] = ((this.spells as any)[level] || []).map((spellName: string) => {
          const { extractedName, isValid } = ExtractAndValidateSpell('Druid', level, levelName, spellName, domains || []);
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
      return adapter.ReplenishPreparedSpells(docId, 'Druid');
    }
  }
});

registerActions({
  'Wild Shape': {
    statusName: 'Wild Shape',
    category: 'class',
    actionType: 'standard',
    maxDailyUsesResolver: (character: ICharacter) => {
      const lvl = character.GetClassLevel('Druid');
      if (lvl >= 18) return 6;
      if (lvl >= 14) return 5;
      if (lvl >= 10) return 4;
      if (lvl >= 7) return 3;
      if (lvl >= 6) return 2;
      return 1;
    },
    calculateDuration: (character: ICharacter) => {
      const lvl = Math.max(1, character.GetClassLevel('Druid'));
      return lvl * 600;
    },
    effects: [
      {
        status: 'Wild Shape',
        description: 'Transformed into an animal, plant, or elemental form (1 hour/Druid level; heals as if rested for a night on transformation).'
      }
    ]
  }
});

ClassesData.set('Druid', Druid);
