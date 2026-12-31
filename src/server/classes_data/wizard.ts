import { ClassesData } from './classes_general_data';
import { ClassData, createClassData } from './class_types';
import { ICharacter } from '../character/icharacter';
import { DescriptionEffect, EffectFactory } from '../character/state/effects';
import { ParsePreparedSlotsDivine } from '../character/parsers/prepared_spells';
import { ExtractAndValidateSpell } from '../character/spells';
import { KnownSpellEntry } from '../character/common_types';
import { registerActions } from '../character/actions/actions_effects';

export const Wizard: ClassData = createClassData({
  name: 'Wizard',
  HD: '1d4',
  skillPointsPerLevel: 2,
  bonusFeatLevels: [1, 5, 10, 15, 20],
  skills: [
    'Concentration',
    'Craft',
    'Decipher Script',
    'Knowledge',
    'Profession',
    'Spellcraft'
  ],

  acAbilityName: 'Dex',
  classAbilities: [
    'Summon Familiar',
    'Scribe Scroll',
    'Bonus Feat',
    'Spell Mastery',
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
    const level = character.GetClassLevel('Wizard');
    if (level <= 0) return;

    character.Special.applyEffect(new DescriptionEffect({
      status: 'Summon Familiar',
      description: 'Can obtain a familiar; grants alertness and special abilities while within arm\'s reach.'
    }));

    // Level 1 bonus feat: Scribe Scroll
    EffectFactory({
      status: 'Wizard Bonus Feats',
      property: 'Feats',
      callback: (char: ICharacter) => {
        if (!char.HasFeat('Scribe Scroll')) {
          char.feats.push([{ status: 'Scribe Scroll', description: 'Wizard bonus feat: Scribe Scroll.' }]);
        }
      }
    }).ApplyEffect(character);
  },

  spellCastingData: {
    casterClass: 'Wizard',
    type: 'Arcane',
    preparation: 'In Advance',
    bonusSpellAbility: 'Int',
    // PHB Table 3-18: Wizard Spells per Day (Levels 0-9)
    spellSlots: [
      /* 0 */ [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 1 */ [3, 1, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 2 */ [4, 2, 0, 0, 0, 0, 0, 0, 0, 0],
      /* 3 */ [4, 2, 1, 0, 0, 0, 0, 0, 0, 0],
      /* 4 */ [4, 3, 2, 0, 0, 0, 0, 0, 0, 0],
      /* 5 */ [4, 3, 2, 1, 0, 0, 0, 0, 0, 0],
      /* 6 */ [4, 3, 3, 2, 0, 0, 0, 0, 0, 0],
      /* 7 */ [4, 4, 3, 2, 1, 0, 0, 0, 0, 0],
      /* 8 */ [4, 4, 3, 3, 2, 0, 0, 0, 0, 0],
      /* 9 */ [4, 4, 4, 3, 2, 1, 0, 0, 0, 0],
      /*10 */ [4, 4, 4, 3, 3, 2, 0, 0, 0, 0],
      /*11 */ [4, 4, 4, 4, 3, 2, 1, 0, 0, 0],
      /*12 */ [4, 4, 4, 4, 3, 3, 2, 0, 0, 0],
      /*13 */ [4, 4, 4, 4, 4, 3, 2, 1, 0, 0],
      /*14 */ [4, 4, 4, 4, 4, 3, 3, 2, 0, 0],
      /*15 */ [4, 4, 4, 4, 4, 4, 3, 2, 1, 0],
      /*16 */ [4, 4, 4, 4, 4, 4, 3, 3, 2, 0],
      /*17 */ [4, 4, 4, 4, 4, 4, 4, 3, 2, 1],
      /*18 */ [4, 4, 4, 4, 4, 4, 4, 3, 3, 2],
      /*19 */ [4, 4, 4, 4, 4, 4, 4, 4, 3, 3],
      /*20 */ [4, 4, 4, 4, 4, 4, 4, 4, 4, 4]
    ],
    spells: {
      0: [
        'Acid Splash', 'Amanuensis', 'Arcane Mark', 'Caltrops', 'Dancing Lights', 'Daze', 'Detect Magic',
        'Detect Poison', 'Disrupt Undead', 'Flare', 'Ghost Sound', 'Launch Bolt', 'Launch Item', 'Light',
        'Mage Hand', 'Mending', 'Message', 'Open/Close', 'Prestidigitation', 'Ray of Frost', 'Read Magic',
        'Repair Minor Damage', 'Resistance', 'Silent Portal', 'Stick', 'Touch of Fatigue'
      ],
      1: [
        'Alarm', 'Benign Transposition', 'Blockade', 'Burning Hands', 'Cause Fear', 'Charm Person',
        'Chill Touch', 'Color Spray', 'Comprehend Languages', 'Corrosive Grasp', 'Detect Secret Doors',
        'Disguise Self', 'Endure Elements', 'Enlarge Person', 'Expeditious Retreat', 'Familiar Pocket',
        'Feather Fall', 'Grease', 'Hypnotism', 'Identify', 'Jump', 'Mage Armor', 'Magic Missile',
        'Magic Weapon', 'Mount', 'Nerveskitter', 'Obscuring Mist', 'Orb of Acid, Lesser',
        'Protection from Chaos', 'Protection from Evil', 'Protection from Good', 'Protection from Law',
        'Ray of Enfeeblement', 'Reduce Person', 'Seething Eyebane', 'Shield', 'Shocking Grasp',
        'Silent Image', 'Sleep', 'Summon Monster I', 'True Casting', 'True Strike', 'Unseen Servant',
        'Wall of Smoke'
      ],
      2: [
        'Acid Arrow', 'Alter Self', 'Arcane Lock', 'Ashstar', 'Baleful Transposition', 'Bear\'s Endurance',
        'Blindness/Deafness', 'Blur', 'Bull\'s Strength', 'Cat\'s Grace', 'Cloud of Bewilderment',
        'Cloud of Knives', 'Command Undead', 'Darkness', 'Darkvision', 'Daze Monster', 'Detect Thoughts',
        'Eagle\'s Splendor', 'False Life', 'Flaming Sphere', 'Fog Cloud', 'Fox\'s Cunning', 'Ghoul Touch',
        'Glitterdust', 'Gust of Wind', 'Heroics', 'Hideous Laughter', 'Hypnotic Pattern', 'Invisibility',
        'Knock', 'Levitate', 'Minor Image', 'Mirror Image', 'Misdirection', 'Owl\'s Wisdom',
        'Protection from Arrows', 'Pyrotechnics', 'Resist Energy', 'Rope Trick', 'Scorching Ray',
        'See Invisibility', 'Shatter', 'Spider Climb', 'Summon Monster II', 'Touch of Idiocy', 'Web',
        'Whispering Wind'
      ],
      3: [
        'Alter Fortune', 'Anticipate Teleportation', 'Arcane Sight', 'Bands of Steel', 'Blink',
        'Clairaudience/Clairvoyance', 'Corpse Candle', 'Daylight', 'Deep Slumber', 'Dimension Step',
        'Dispel Magic', 'Displacement', 'Fireball', 'Flame Arrow', 'Fly', 'Gaseous Form',
        'Gentle Repose', 'Halt Undead', 'Haste', 'Heroism', 'Hold Person', 'Invisibility Sphere',
        'Keen Edge', 'Lightning Bolt', 'Mage Armor, Greater', 'Magic Circle against Chaos',
        'Magic Circle against Evil', 'Magic Circle against Good', 'Magic Circle against Law',
        'Magic Weapon, Greater', 'Major Image', 'Melf\'s Unicorn Arrow', 'Mestil\'s Acid Breath',
        'Nondetection', 'Phantom Steed', 'Protection from Energy', 'Ray of Exhaustion', 'Slow',
        'Stinking Cloud', 'Suggestion', 'Summon Monster III', 'Tiny Hut', 'Tongues', 'Vampiric Touch',
        'Water Breathing', 'Wind Wall'
      ],
      4: [
        'Arcane Eye', 'Assay Spell Resistance', 'Bestow Curse', 'Black Tentacles', 'Bloodstar',
        'Celerity', 'Charm Monster', 'Confusion', 'Crushing Despair', 'Dimension Door',
        'Dimensional Anchor', 'Enervation', 'Enlarge Person, Mass', 'Fear', 'Fire Shield', 'Fire Trap',
        'Geas, Lesser', 'Globe of Invulnerability, Lesser', 'Greater Invisibility', 'Invisibility, Greater',
        'Ice Storm', 'Phantasmal Killer', 'Polymorph', 'Remove Curse', 'Resilient Sphere', 'Scrying',
        'Shout', 'Solid Fog', 'Stone Shape', 'Stoneskin', 'Summon Monster IV', 'Wall of Fire',
        'Wall of Ice', 'Wall of Sand'
      ],
      5: [
        'Baleful Polymorph', 'Break Enchantment', 'Cloudkill', 'Cone of Cold', 'Contact Other Plane',
        'Dismissal', 'Dominate Person', 'Evacuation Rune', 'Feeblemind', 'Friend to Foe', 'Hold Monster',
        'Magic Jar', 'Mind Fog', 'Overland Flight', 'Passwall', 'Permanency', 'Persistent Image',
        'Prying Eyes', 'Sending', 'Shadow Evocation', 'Summon Monster V', 'Telekinesis',
        'Telepathic Bond', 'Teleport', 'Transmute Rock to Mud', 'Wall of Force', 'Wall of Good',
        'Wall of Stone', 'Waves of Fatigue'
      ],
      6: [
        'Acid Fog', 'Analyze Dweomer', 'Antimagic Field', 'Bear\'s Endurance, Mass', 'Bull\'s Strength, Mass',
        'Cat\'s Grace, Mass', 'Chain Lightning', 'Circle of Death', 'Contingency', 'Create Undead',
        'Disintegrate', 'Dispel Magic, Greater', 'Eagle\'s Splendor, Mass', 'Eyebite', 'Flesh to Stone',
        'Fox\'s Cunning, Mass', 'Freezing Fog', 'Freezing Sphere', 'Geas/Quest', 'Globe of Invulnerability',
        'Heroism, Greater', 'Legend Lore', 'Mislead', 'Move Earth', 'Owl\'s Wisdom, Mass',
        'Planar Binding', 'Repulsion', 'Shadow Walk', 'Suggestion, Mass', 'Summon Monster VI',
        'Transformation', 'True Seeing', 'Tunnel Swallow', 'Undeath to Death', 'Veil', 'Wall of Iron'
      ],
      7: [
        'Arcane Sight, Greater', 'Banishment', 'Choking Cobwebs', 'Control Undead', 'Control Weather',
        'Delayed Blast Fireball', 'Ethereal Jaunt', 'Finger of Death', 'Forcecage', 'Hold Person, Mass',
        'Insanity', 'Invisibility, Mass', 'Limited Wish', 'Magnificent Mansion', 'Phase Door',
        'Plane Shift', 'Power Word Blind', 'Prismatic Spray', 'Project Image', 'Reverse Gravity',
        'Scrying, Greater', 'Shadow Conjuration, Greater', 'Simulacrum', 'Spell Turning', 'Stun Ray',
        'Summon Monster VII', 'Teleport, Greater', 'Teleport Object', 'Vision', 'Waves of Exhaustion'
      ],
      8: [
        'Antipathy', 'Binding', 'Charm Monster, Mass', 'Clone', 'Create Greater Undead',
        'Demand', 'Dimensional Lock', 'Discern Location', 'Horrid Wilting', 'Incendiary Cloud',
        'Iron Body', 'Irresistible Dance', 'Maze', 'Mind Blank', 'Moment of Prescience',
        'Planar Binding, Greater', 'Polar Ray', 'Polymorph Any Object', 'Power Word Stun',
        'Prismatic Wall', 'Protection from Spells', 'Prying Eyes, Greater', 'Screen',
        'Shadow Evocation, Greater', 'Shout, Greater', 'Summon Monster VIII', 'Sunburst',
        'Sympathy', 'Temporal Stasis', 'Trap the Soul'
      ],
      9: [
        'Astral Projection', 'Crushing Hand', 'Dominate Monster', 'Energy Drain', 'Etherealness',
        'Foresight', 'Freedom', 'Gate', 'Hold Monster, Mass', 'Imprisonment', 'Mage\'s Disjunction',
        'Meteor Swarm', 'Power Word Kill', 'Prismatic Sphere', 'Refuge', 'Shades', 'Shapechange',
        'Soul Bind', 'Summon Monster IX', 'Teleportation Circle', 'Time Stop', 'Wail of the Banshee',
        'Weird', 'Wish'
      ]
    },
    getKnownSpells(_character: Readonly<ICharacter>, maxLevel: number, domains?: string[]) {
      const knownSpells: Record<string, KnownSpellEntry[]> = {};
      for (let level = 0; level <= maxLevel; level++) {
        const levelName = String(level);
        knownSpells[levelName] = ((this.spells as any)[level] || []).map((spellName: string) => {
          const { extractedName, isValid } = ExtractAndValidateSpell('Wizard', level, levelName, spellName, domains || []);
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
      return adapter.ReplenishPreparedSpells(docId, 'Wizard');
    }
  }
});

registerActions({
  'Abrupt Jaunt': {
    statusName: 'Abrupt Jaunt',
    category: 'class',
    actionType: 'immediate',
    maxDailyUsesResolver: (character: ICharacter) =>
      Math.max(1, character.abilities.Int ? character.abilities.Int.modifier : 1),
    calculateDuration: () => 0,
    effects: [
      {
        status: 'Abrupt Jaunt',
        description: 'Immediate action: teleport up to 10 feet to an unoccupied space you can see (PHB II, p. 70).'
      }
    ]
  }
});

ClassesData.set('Wizard', Wizard);
