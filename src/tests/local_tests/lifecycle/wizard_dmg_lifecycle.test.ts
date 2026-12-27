import { DMG_WIZARD_LV1_SHEET } from './dmg_starter_sheets';
import { LifecycleRunner } from './lifecycle_runner';
import {
  oracleAbilityMod,
  oracleBaseSave,
  oracleCumulativeSkillPoints,
  oracleDmgSpellsPerDayString,
  oracleRegularSlotsPerDay,
  oracleSpellSaveDc,
  oracleTotalFeatCount
} from './phb35_oracle';

const WIZARD_BONUS_FEAT_LEVELS = [1, 5, 10, 15, 20];

// DMG Table 4-22 average d4 HP progression (4+1=5 at Lv 1, +3/+4/+4 to reach 16 at Lv 4, then alternating 2 & 3 -> +14 per 4 levels: 16, 30, 44, 58, 72)
const WIZARD_HP_ROLLS: Record<number, number> = {
  2: 2, 3: 3, 4: 3,
  5: 2, 6: 3, 7: 2, 8: 3,
  9: 2, 10: 3, 11: 2, 12: 3,
  13: 2, 14: 3, 15: 2, 16: 3,
  17: 2, 18: 3, 19: 2, 20: 3
};

// Permanent Int scores across Levels 1..20 (+1 Int at Lv 4, 8, 12, 16, 20; Headband of Intellect does NOT grant skill points per PHB p. 259!)
const WIZARD_PERMANENT_INT_BY_LEVEL: number[] = [
  /* 1..3  */ 15, 15, 15,
  /* 4..7  */ 16, 16, 16, 16,
  /* 8..11 */ 17, 17, 17, 17,
  /* 12..15*/ 18, 18, 18, 18,
  /* 16..19*/ 19, 19, 19, 19,
  /* 20    */ 20
];

const WIZARD_LEVEL_FEATS: Record<number, string[]> = {
  3: ['Extend Spell'],
  5: ['Empower Spell'],
  6: ['Craft Wondrous Item'],
  9: ['Silent Spell'],
  10: ['Maximize Spell'],
  12: ['Still Spell'],
  15: ['Quicken Spell', 'Craft Staff'],
  18: ['Widen Spell'],
  20: ['Heighten Spell']
};

function buildWizardSkillAllocation(level: number): Record<string, number> {
  const permInt = WIZARD_PERMANENT_INT_BY_LEVEL[level - 1];
  const budget = 2 + oracleAbilityMod(permInt) + 1; // Wizard 2 + IntMod + 1 Human (5, 6, 7, or 8)
  const orderedSkills = [
    'Concentration',
    'Spellcraft',
    'Knowledge (arcana)',
    'Knowledge (the planes)',
    'Decipher Script',
    'Knowledge (religion)',
    'Knowledge (nature)',
    'Knowledge (dungeoneering)'
  ];
  const alloc: Record<string, number> = {};
  for (let i = 0; i < budget; i++) {
    alloc[orderedSkills[i]] = 1;
  }
  return alloc;
}

describe('Track 3 Gold Standard Lifecycle: DMG Table 4-22 Wizard (Level 1 -> 20)', () => {
  let runner: LifecycleRunner;

  beforeEach(() => {
    runner = new LifecycleRunner('dmg_wizard', DMG_WIZARD_LV1_SHEET);
  });

  afterEach(() => {
    runner.dispose();
  });

  test('Evolves Human Wizard from Level 1 to Level 20 matching DMG Table 4-22 & strict PHB non-retroactive Int skill rules', () => {
    // --- CHECKPOINT: LEVEL 1 (DMG pp. 125-126, Table 4-22) ---
    runner.assertDmgCheckpoint({
      label: 'Wizard Lv 1',
      totalLevel: 1,
      classes: [{ name: 'Wizard', level: 1 }],
      hp: { current: 5, max: 5 },
      ac: { normal: 12, touch: 12, flatFooted: 10 },
      saves: {
        Fort: oracleBaseSave('poor', 1) + oracleAbilityMod(13), // +1
        Ref: oracleBaseSave('poor', 1) + oracleAbilityMod(14),  // +2
        Will: oracleBaseSave('good', 1) + oracleAbilityMod(12)  // +3
      },
      baseAbilities: { Str: 10, Dex: 14, Con: 13, Int: 15, Wis: 12, Cha: 8 },
      weapons: [
        { nameContains: 'Quarterstaff', fullAttackSummary: '+0' },
        { nameContains: 'Light Crossbow', fullAttackSummary: '+2' }
      ],
      featCount: oracleTotalFeatCount(1, true, WIZARD_BONUS_FEAT_LEVELS), // 3 (incl. Scribe Scroll)
      requiredFeats: ['Scribe Scroll'],
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, [15], true), // 20
      caster: {
        className: 'Wizard',
        casterLevel: 1,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Wizard', 1, 15),
        dmgSpellsPerDayString: '3/2',
        verifyPreparedLinesSynced: true
      }
    });

    const advanceWizardTo = (targetLevel: number) => {
      const curLvl = runner.getRep().classes[0].level;
      for (let lvl = curLvl + 1; lvl <= targetLevel; lvl++) {
        runner.grantXpForLevel(lvl, `Arcane research & dungeon XP reaching Wizard ${lvl}`);
        runner.levelUp({
          className: 'Wizard',
          hpRoll: WIZARD_HP_ROLLS[lvl],
          ...(lvl % 4 === 0 ? { abilityIncrease: 'Int' as const } : {}),
          skillIncreases: buildWizardSkillAllocation(lvl),
          feats: WIZARD_LEVEL_FEATS[lvl] || []
        });
      }
    };

    // --- EVOLVE TO LEVEL 4 & EQUIP DMG LV 4 GEAR ---
    advanceWizardTo(4);
    runner.equipFromBackpack('Bracers of Armor +1');

    // DMG Table 4-22 Lv 4: HP 16, AC 13, Melee +2, Ranged +4, F/R/W +2/+3/+5, Spells 4/4/3
    // Documented DMG Table 4-22 errata: Skill points are strictly non-retroactive (20 + 5 + 5 + 6 = 36 for Human, NOT retroactive!)
    runner.assertDmgCheckpoint({
      label: 'Wizard Lv 4',
      totalLevel: 4,
      classes: [{ name: 'Wizard', level: 4 }],
      hp: { current: 16, max: 16 },
      ac: { normal: 13, touch: 12, flatFooted: 11 },
      saves: { Fort: 2, Ref: 3, Will: 5 },
      baseAbilities: { Int: 16 },
      weapons: [
        { nameContains: 'Quarterstaff', fullAttackSummary: '+2' },
        { nameContains: 'Light Crossbow', fullAttackSummary: '+4' }
      ],
      featCount: oracleTotalFeatCount(4, true, WIZARD_BONUS_FEAT_LEVELS), // 4
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, WIZARD_PERMANENT_INT_BY_LEVEL.slice(0, 4), true), // 36
      caster: {
        className: 'Wizard',
        casterLevel: 4,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Wizard', 4, 16),
        dmgSpellsPerDayString: '4/4/3',
        verifyPreparedLinesSynced: true
      }
    });

    // --- EVOLVE TO LEVEL 8 & EQUIP DMG LV 8 GEAR ---
    advanceWizardTo(8);
    runner.swapGear(
      ['Bracers of Armor +1', 'Light Crossbow'],
      ['Bracers of Armor +2', 'Ring of Protection +1', 'Cloak of Resistance +1', 'Masterwork Light Crossbow']
    );

    // DMG Table 4-22 Lv 8: HP 30, AC 15, Melee +4, Ranged +7, F/R/W +4/+5/+8 (w/ Cloak +1), Spells 4/5/4/4/2
    runner.assertDmgCheckpoint({
      label: 'Wizard Lv 8',
      totalLevel: 8,
      classes: [{ name: 'Wizard', level: 8 }],
      hp: { current: 30, max: 30 },
      ac: { normal: 15, touch: 13, flatFooted: 13 },
      saves: { Fort: 4, Ref: 5, Will: 8 },
      baseAbilities: { Int: 17 },
      weapons: [
        { nameContains: 'Quarterstaff', fullAttackSummary: '+4' },
        { nameContains: 'Masterwork Light Crossbow', fullAttackSummary: '+7' }
      ],
      featCount: oracleTotalFeatCount(8, true, WIZARD_BONUS_FEAT_LEVELS), // 6
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, WIZARD_PERMANENT_INT_BY_LEVEL.slice(0, 8), true), // 60
      caster: {
        className: 'Wizard',
        casterLevel: 8,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Wizard', 8, 17),
        dmgSpellsPerDayString: '4/5/4/4/2',
        verifyPreparedLinesSynced: true
      }
    });

    // --- EVOLVE TO LEVEL 12 (equipping Headband of Intellect +2 right before Lv 12 so bonus slots also expand) ---
    advanceWizardTo(11);
    runner.equipFromBackpack('Headband of Intellect +2');
    advanceWizardTo(12);
    runner.swapGear(
      ['Bracers of Armor +2', 'Cloak of Resistance +1'],
      ['Bracers of Armor +3', 'Amulet of Natural Armor +1', 'Cloak of Resistance +2']
    );

    // DMG Table 4-22 Lv 12: HP 44, AC 17, Melee +6/+1, Ranged +9/+4, F/R/W +7/+8/+11, Spells 4/6/5/5/4/4/2
    // Verify Headband of Intellect +2 raises effective Int to 20 (granting bonus spells) WITHOUT inflating skill point budget!
    runner.assertDmgCheckpoint({
      label: 'Wizard Lv 12',
      totalLevel: 12,
      classes: [{ name: 'Wizard', level: 12 }],
      hp: { current: 44, max: 44 },
      ac: { normal: 17, touch: 13, flatFooted: 15 },
      saves: { Fort: 7, Ref: 8, Will: 11 },
      baseAbilities: { Int: 18 },
      effectiveAbilities: { Int: 20 },
      weapons: [
        { nameContains: 'Quarterstaff', fullAttackSummary: '+6/+1' },
        { nameContains: 'Masterwork Light Crossbow', fullAttackSummary: '+9/+4' }
      ],
      featCount: oracleTotalFeatCount(12, true, WIZARD_BONUS_FEAT_LEVELS), // 9
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, WIZARD_PERMANENT_INT_BY_LEVEL.slice(0, 12), true), // 85
      caster: {
        className: 'Wizard',
        casterLevel: 12,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Wizard', 12, 20),
        dmgSpellsPerDayString: '4/6/5/5/4/4/2',
        verifyPreparedLinesSynced: true
      }
    });

    // --- EVOLVE TO LEVEL 16 (equipping Gloves of Dexterity +2 at Lv 14 & Headband +4 at Lv 15 per DMG p. 125) ---
    advanceWizardTo(14);
    runner.equipFromBackpack('Gloves of Dexterity +2');
    advanceWizardTo(15);
    runner.swapGear(['Headband of Intellect +2'], ['Headband of Intellect +4']);
    advanceWizardTo(16);
    runner.swapGear(
      ['Bracers of Armor +3', 'Ring of Protection +1', 'Cloak of Resistance +2'],
      ['Bracers of Armor +4', 'Ring of Protection +2', 'Cloak of Resistance +3']
    );

    // DMG Table 4-22 Lv 16: HP 58, AC 20, Melee +8/+3, Ranged +12/+7, F/R/W +9/+11/+14, Spells 4/6/6/5/5/5/4/3/2
    runner.assertDmgCheckpoint({
      label: 'Wizard Lv 16',
      totalLevel: 16,
      classes: [{ name: 'Wizard', level: 16 }],
      hp: { current: 58, max: 58 },
      ac: { normal: 20, touch: 15, flatFooted: 17 },
      saves: { Fort: 9, Ref: 11, Will: 14 },
      baseAbilities: { Int: 19, Dex: 14 },
      effectiveAbilities: { Int: 23, Dex: 16 },
      weapons: [
        { nameContains: 'Quarterstaff', fullAttackSummary: '+8/+3' },
        { nameContains: 'Masterwork Light Crossbow', fullAttackSummary: '+12/+7' }
      ],
      featCount: oracleTotalFeatCount(16, true, WIZARD_BONUS_FEAT_LEVELS), // 11
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, WIZARD_PERMANENT_INT_BY_LEVEL.slice(0, 16), true), // 113
      caster: {
        className: 'Wizard',
        casterLevel: 16,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Wizard', 16, 23),
        dmgSpellsPerDayString: '4/6/6/5/5/5/4/3/2',
        verifyPreparedLinesSynced: true
      }
    });

    // --- EVOLVE TO LEVEL 20 (equipping Headband of Intellect +6 at Lv 17 per DMG p. 125) ---
    advanceWizardTo(17);
    runner.swapGear(['Headband of Intellect +4'], ['Headband of Intellect +6']);
    advanceWizardTo(20);
    runner.swapGear(
      ['Bracers of Armor +4', 'Amulet of Natural Armor +1', 'Ring of Protection +2', 'Cloak of Resistance +3', 'Masterwork Light Crossbow'],
      ['Bracers of Armor +5', 'Amulet of Natural Armor +2', 'Ring of Protection +3', 'Cloak of Resistance +5', '+1 Light Crossbow']
    );

    // DMG Table 4-22 Lv 20: HP 72, AC 23, Melee +10/+5, Ranged +14/+9, F/R/W +12/+14/+18, Spells 4/6/6/6/6/5/5/5/5/4
    runner.assertDmgCheckpoint({
      label: 'Wizard Lv 20',
      totalLevel: 20,
      classes: [{ name: 'Wizard', level: 20 }],
      hp: { current: 72, max: 72 },
      ac: { normal: 23, touch: 16, flatFooted: 20 },
      saves: { Fort: 12, Ref: 14, Will: 18 },
      baseAbilities: { Int: 20 },
      effectiveAbilities: { Int: 26, Dex: 16 },
      weapons: [
        { nameContains: 'Quarterstaff', fullAttackSummary: '+10/+5' },
        { nameContains: '+1 Light Crossbow', fullAttackSummary: '+14/+9' }
      ],
      featCount: oracleTotalFeatCount(20, true, WIZARD_BONUS_FEAT_LEVELS), // 13
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, WIZARD_PERMANENT_INT_BY_LEVEL, true), // 142
      caster: {
        className: 'Wizard',
        casterLevel: 20,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Wizard', 20, 26),
        dmgSpellsPerDayString: oracleDmgSpellsPerDayString('Wizard', 20, 26), // "4/6/6/6/6/5/5/5/5/4"
        verifyPreparedLinesSynced: true
      }
    });

    // --- ACTIVE ARCANE SPELLCASTING & METAMAGIC LIFECYCLE AT LEVEL 20 ---
    // Prepare Shield (Lv 1), [Empowered] Fireball (Lv 3 + 2 = Lv 5), Time Stop (Lv 9), and Meteor Swarm (Lv 9)
    runner.prepareSpell('Wizard', '1', 2, 'Shield');
    runner.prepareSpell('Wizard', '5', 0, '[Empowered] Fireball');
    runner.prepareSpell('Wizard', '9', 0, 'Time Stop');
    const afterPrep = runner.prepareSpell('Wizard', '9', 1, 'Meteor Swarm');

    const wizCasting = afterPrep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Wizard');
    expect(wizCasting.preparedSpells['5'][0].spell).toBe('[Empowered] Fireball');
    expect(wizCasting.preparedSpells['5'][0].isValid).toBe(true);
    // Empowered spell uses base spell level (3) for Save DC per PHB p. 88: 10 + 3 + Int(+8) = 21!
    expect(wizCasting.preparedSpells['5'][0].saveDc).toBe(oracleSpellSaveDc(3, 26));
    expect(wizCasting.preparedSpells['9'][0].spell).toBe('Time Stop');
    expect(wizCasting.preparedSpells['9'][0].isValid).toBe(true);
    // Meteor Swarm (9th level): Save DC = 10 + 9 + Int(+8) = 27!
    expect(wizCasting.preparedSpells['9'][1].saveDc).toBe(oracleSpellSaveDc(9, 26));

    // Cast Shield -> AC jumps from 23 to 27 (+4 Shield bonus)
    const afterShield = runner.castPreparedSpell('Wizard', '1', 2, 'Shield');
    expect(afterShield.ac.bonus).toBe(27);

    // Cast [Empowered] Fireball & Time Stop, then Long Rest -> slots replenish and Shield expires
    runner.castPreparedSpell('Wizard', '5', 0, '[Empowered] Fireball');
    const afterTimeStop = runner.castPreparedSpell('Wizard', '9', 0, 'Time Stop');
    expect(afterTimeStop.spellCasting.classSpellCastingData[0].preparedSpells['9'][0].used).toBe(true);

    const afterRest = runner.longRest();
    expect(afterRest.ac.bonus).toBe(23);
    expect(afterRest.spellCasting.classSpellCastingData[0].preparedSpells['5'][0].used).toBe(false);
    expect(afterRest.spellCasting.classSpellCastingData[0].preparedSpells['9'][0].used).toBe(false);
  });
});
