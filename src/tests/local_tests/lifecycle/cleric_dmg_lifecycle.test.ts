import { DMG_CLERIC_LV1_SHEET } from './dmg_starter_sheets';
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

// DMG Table 4-14 average d8 HP progression (8 at Lv 1, then alternating 4 and 5 -> +6/+7 w/ Con +2 => 10, 29, 55, 81, 107, 133)
const CLERIC_HP_ROLLS: Record<number, number> = {
  2: 4, 3: 5, 4: 4,
  5: 5, 6: 4, 7: 5, 8: 4,
  9: 5, 10: 4, 11: 5, 12: 4,
  13: 5, 14: 4, 15: 5, 16: 4,
  17: 5, 18: 4, 19: 5, 20: 4
};

const CLERIC_LEVEL_FEATS: Record<number, string[]> = {
  3: ['Brew Potion'],
  6: ['Craft Wondrous Item'],
  9: ['Empower Spell'],
  12: ['Craft Magic Arms and Armor'],
  15: ['Quicken Spell'],
  18: ['Maximize Spell']
};

describe('Track 3 Gold Standard Lifecycle: DMG Table 4-14 Cleric (Level 1 -> 20)', () => {
  let runner: LifecycleRunner;

  beforeEach(() => {
    runner = new LifecycleRunner('dmg_cleric', DMG_CLERIC_LV1_SHEET);
  });

  afterEach(() => {
    runner.dispose();
  });

  test('Evolves Human Cleric (Healing & Protection) from Level 1 to Level 20 matching DMG Table 4-14 & PHB 3.5 Oracle', () => {
    // --- CHECKPOINT: LEVEL 1 (DMG pp. 114-115, Table 4-14) ---
    const lv1Rep = runner.assertDmgCheckpoint({
      label: 'Cleric Lv 1',
      totalLevel: 1,
      classes: [{ name: 'Cleric', level: 1 }],
      hp: { current: 10, max: 10 },
      // Splint Mail (+6) + Heavy Steel Shield (+2) + Dex (-1) = AC 17, Touch 9, FF 17
      ac: { normal: 17, touch: 9, flatFooted: 17 },
      saves: {
        Fort: oracleBaseSave('good', 1) + oracleAbilityMod(14), // +4
        Ref: oracleBaseSave('poor', 1) + oracleAbilityMod(8),   // -1
        Will: oracleBaseSave('good', 1) + oracleAbilityMod(15)  // +4
      },
      baseAbilities: { Str: 13, Dex: 8, Con: 14, Int: 10, Wis: 15, Cha: 12 },
      weapons: [
        { nameContains: 'Masterwork Morningstar', fullAttackSummary: '+2' },
        { nameContains: 'Light Crossbow', fullAttackSummary: '-1' }
      ],
      featCount: oracleTotalFeatCount(1, true), // 2
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, [10], true), // 12
      caster: {
        className: 'Cleric',
        casterLevel: 1,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Cleric', 1, 15),
        dmgSpellsPerDayString: '3/3', // DMG Table 4-14: "3/3*"
        verifyPreparedLinesSynced: true
      }
    });

    // Verify Cleric class & Protection domain actions are active
    expect(lv1Rep.actions).toContain('Turn Undead');
    expect(lv1Rep.actions).toContain('Protective Ward');

    const advanceClericOneLevel = (lvl: number) => {
      runner.grantXpForLevel(lvl, `Sacred pilgrimage reaching Cleric ${lvl}`);
      runner.levelUp({
        className: 'Cleric',
        hpRoll: CLERIC_HP_ROLLS[lvl],
        ...(lvl % 4 === 0 ? { abilityIncrease: 'Wis' as const } : {}),
        skillIncreases: {
          Concentration: 1,
          'Knowledge (religion)': 1,
          Spellcraft: 1
        },
        feats: CLERIC_LEVEL_FEATS[lvl] || []
      });
    };

    const advanceClericTo = (targetLevel: number) => {
      const curLvl = runner.getRep().classes[0].level;
      for (let lvl = curLvl + 1; lvl <= targetLevel; lvl++) {
        advanceClericOneLevel(lvl);
      }
    };

    // --- EVOLVE TO LEVEL 4 & EQUIP DMG LV 4 GEAR ---
    advanceClericTo(4);
    runner.swapGear(['Splint Mail'], ['Full Plate']);

    // DMG Table 4-14 Lv 4: HP 29, AC 19, Melee +5, Ranged +2, F/R/W +6/+0/+7, Spells 5/5/4*
    runner.assertDmgCheckpoint({
      label: 'Cleric Lv 4',
      totalLevel: 4,
      classes: [{ name: 'Cleric', level: 4 }],
      hp: { current: 29, max: 29 },
      ac: { normal: 19, touch: 9, flatFooted: 19 },
      saves: { Fort: 6, Ref: 0, Will: 7 },
      baseAbilities: { Wis: 16 },
      weapons: [
        { nameContains: 'Masterwork Morningstar', fullAttackSummary: '+5' },
        { nameContains: 'Light Crossbow', fullAttackSummary: '+2' }
      ],
      featCount: oracleTotalFeatCount(4, true), // 3
      caster: {
        className: 'Cleric',
        casterLevel: 4,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Cleric', 4, 16),
        dmgSpellsPerDayString: oracleDmgSpellsPerDayString('Cleric', 4, 16), // "5/5/4"
        verifyPreparedLinesSynced: true
      }
    });

    // --- EVOLVE TO LEVEL 8 & EQUIP DMG LV 8 GEAR ---
    advanceClericTo(8);
    runner.swapGear(
      ['Full Plate', 'Heavy Steel Shield'],
      ['+1 Full Plate', '+1 Heavy Steel Shield']
    );

    // DMG Table 4-14 Lv 8: HP 55, AC 21, Melee +8/+3, Ranged +5/+0, F/R/W +8/+1/+9, Spells 6/6/5/5/3*
    runner.assertDmgCheckpoint({
      label: 'Cleric Lv 8',
      totalLevel: 8,
      classes: [{ name: 'Cleric', level: 8 }],
      hp: { current: 55, max: 55 },
      ac: { normal: 21, touch: 9, flatFooted: 21 },
      saves: { Fort: 8, Ref: 1, Will: 9 },
      baseAbilities: { Wis: 17 },
      weapons: [
        { nameContains: 'Masterwork Morningstar', fullAttackSummary: '+8/+3' },
        { nameContains: 'Light Crossbow', fullAttackSummary: '+5/+0' }
      ],
      featCount: oracleTotalFeatCount(8, true), // 4
      caster: {
        className: 'Cleric',
        casterLevel: 8,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Cleric', 8, 17),
        dmgSpellsPerDayString: '6/6/5/5/3',
        verifyPreparedLinesSynced: true
      }
    });

    // --- EVOLVE TO LEVEL 12 (equipping Periapt of Wisdom +2 at Lv 10 per DMG p. 114) ---
    advanceClericTo(10);
    runner.equipFromBackpack('Periapt of Wisdom +2');
    advanceClericTo(12);
    runner.swapGear(
      ['Masterwork Morningstar'],
      ['Amulet of Natural Armor +1', 'Ring of Protection +1', '+1 Morningstar']
    );

    // DMG Table 4-14 Lv 12: HP 81, Melee +11/+6, Ranged +8/+3, F/R/W +10/+3/+13, Spells 6/8/6/6/5/5/3*
    // Documented DMG p. 115 vs. DMG p. 214 Body-Slot Errata: Table 4-14 equips BOTH Periapt of Wisdom +2 (Neck)
    // AND Amulet of Natural Armor +1 (Neck). Per DMG p. 214, a character has only 1 Neck slot, so our engine
    // enforces the Neck limit (flagging Amulet in parseWarnings) for a strict D&D 3.5 legal AC of 22 (vs printed 23).
    const lv12Rep = runner.assertDmgCheckpoint({
      label: 'Cleric Lv 12',
      totalLevel: 12,
      classes: [{ name: 'Cleric', level: 12 }],
      hp: { current: 81, max: 81 },
      ac: { normal: 22, touch: 10, flatFooted: 22 },
      saves: { Fort: 10, Ref: 3, Will: 13 },
      baseAbilities: { Wis: 18 },
      effectiveAbilities: { Wis: 20 },
      weapons: [
        { nameContains: '+1 Morningstar', fullAttackSummary: '+11/+6' },
        { nameContains: 'Light Crossbow', fullAttackSummary: '+8/+3' }
      ],
      featCount: oracleTotalFeatCount(12, true), // 6
      caster: {
        className: 'Cleric',
        casterLevel: 12,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Cleric', 12, 20),
        dmgSpellsPerDayString: '6/8/6/6/5/5/3',
        verifyPreparedLinesSynced: true
      }
    });
    expect(lv12Rep.parseWarnings.some(w => /neck/i.test(w))).toBe(true);
    // Return conflicting Amulet of Natural Armor +1 to Possessions so Periapt of Wisdom owns the 1 Neck slot cleanly at Lv 14-20
    runner.unequipToBackpack('Amulet of Natural Armor +1');

    // --- EVOLVE TO LEVEL 16 (equipping Gloves of Dexterity +2 at Lv 13 & Periapt +4 at Lv 14 per DMG p. 114) ---
    advanceClericTo(13);
    runner.equipFromBackpack('Gloves of Dexterity +2');
    advanceClericTo(14);
    runner.swapGear(['Periapt of Wisdom +2'], ['Periapt of Wisdom +4']);
    advanceClericTo(16);
    runner.swapGear(
      ['+1 Full Plate', '+1 Heavy Steel Shield'],
      ['+2 Full Plate', '+2 Heavy Steel Shield']
    );

    // DMG Table 4-14 Lv 16: HP 107, strict 1-Neck-slot legal AC 25 (printed 26 w/ illegal 2nd Neck amulet),
    // Melee +14/+9/+4, Ranged +12/+7/+2, F/R/W +12/+5/+16, Spells 6/8/8/7/6/6/5/4/3*
    runner.assertDmgCheckpoint({
      label: 'Cleric Lv 16',
      totalLevel: 16,
      classes: [{ name: 'Cleric', level: 16 }],
      hp: { current: 107, max: 107 },
      ac: { normal: 25, touch: 11, flatFooted: 25 },
      saves: { Fort: 12, Ref: 5, Will: 16 },
      baseAbilities: { Wis: 19, Dex: 8 },
      effectiveAbilities: { Wis: 23, Dex: 10 },
      weapons: [
        { nameContains: '+1 Morningstar', fullAttackSummary: '+14/+9/+4' },
        { nameContains: 'Light Crossbow', fullAttackSummary: '+12/+7/+2' }
      ],
      featCount: oracleTotalFeatCount(16, true), // 7
      caster: {
        className: 'Cleric',
        casterLevel: 16,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Cleric', 16, 23),
        dmgSpellsPerDayString: '6/8/8/7/6/6/5/4/3',
        verifyPreparedLinesSynced: true
      }
    });

    // --- EVOLVE TO LEVEL 20 (equipping Periapt of Wisdom +6 at Lv 17 per DMG p. 114) ---
    advanceClericTo(17);
    runner.swapGear(['Periapt of Wisdom +4'], ['Periapt of Wisdom +6']);
    advanceClericTo(20);

    // DMG Table 4-14 Lv 20: HP 133, strict 1-Neck-slot legal AC 25 (printed 26 w/ illegal 2nd Neck amulet),
    // Melee +17/+12/+7, Ranged +15/+10/+5, F/R/W +14/+6/+20, Spells 6/8/8/8/8/7/6/6/6/5*
    runner.assertDmgCheckpoint({
      label: 'Cleric Lv 20',
      totalLevel: 20,
      classes: [{ name: 'Cleric', level: 20 }],
      hp: { current: 133, max: 133 },
      ac: { normal: 25, touch: 11, flatFooted: 25 },
      saves: { Fort: 14, Ref: 6, Will: 20 },
      baseAbilities: { Wis: 20 },
      effectiveAbilities: { Wis: 26, Dex: 10 },
      weapons: [
        { nameContains: '+1 Morningstar', fullAttackSummary: '+17/+12/+7' },
        { nameContains: 'Light Crossbow', fullAttackSummary: '+15/+10/+5' }
      ],
      featCount: oracleTotalFeatCount(20, true), // 8
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, new Array(20).fill(10), true), // 69
      caster: {
        className: 'Cleric',
        casterLevel: 20,
        regularSlotsPerDay: oracleRegularSlotsPerDay('Cleric', 20, 26),
        dmgSpellsPerDayString: '6/8/8/8/8/7/6/6/6/5',
        verifyPreparedLinesSynced: true
      }
    });

    // --- ACTIVE DIVINE SPELLCASTING LIFECYCLE AT LEVEL 20 (Auto-expanded Level 4 & Level 9 slots!) ---
    // Prepare Divine Power (Lv 4), Miracle (Lv 9), and Prismatic Sphere (Lv 9 Protection Domain) purely via OnPrepareSpell
    runner.prepareSpell('Cleric', '4', 0, 'Divine Power');
    runner.prepareSpell('Cleric', '9', 0, 'Miracle');
    const afterPrep = runner.prepareSpell('Cleric', '9 - domain', 0, 'Prismatic Sphere');

    const clericCasting = afterPrep.spellCasting.classSpellCastingData.find((c: any) => c.className === 'Cleric');
    expect(clericCasting.preparedSpells['9'][0].spell).toBe('Miracle');
    expect(clericCasting.preparedSpells['9'][0].isValid).toBe(true);
    expect(clericCasting.preparedSpells['9 - domain'][0].spell).toBe('Prismatic Sphere');
    expect(clericCasting.preparedSpells['9 - domain'][0].isValid).toBe(true);

    // Check Save DC on a saving-throw 9th-level spell (Implosion: Fort negates -> DC 10 + 9 + Wis +8 = 27)
    const afterImplosionPrep = runner.prepareSpell('Cleric', '9', 1, 'Implosion');
    const implosionSlot = afterImplosionPrep.spellCasting.classSpellCastingData[0].preparedSpells['9'][1];
    expect(implosionSlot.saveDc).toBe(oracleSpellSaveDc(9, 26)); // 27

    // Cast Divine Power -> BAB becomes +20 (4 iteratives!), Str becomes 13 + 6 = 19 (+4), Temp HP +20!
    // Morningstar full attack jumps from +17/+12/+7 to +25/+20/+15/+10!
    const afterDivinePower = runner.castPreparedSpell('Cleric', '4', 0, 'Divine Power');
    const buffedMorningstar = afterDivinePower.weapons.find((w: any) => w.name.includes('+1 Morningstar'));
    expect(buffedMorningstar.fullAttack.normal.summaryString).toBe('+25/+20/+15/+10');
    expect(
      afterDivinePower.spellCasting.classSpellCastingData[0].preparedSpells['4'][0].used
    ).toBe(true);

    // Long Rest clears active buffs and replenishes all cast divine spell slots
    const afterRest = runner.longRest();
    expect(afterRest.statuses).toHaveLength(0);
    expect(
      afterRest.spellCasting.classSpellCastingData[0].preparedSpells['4'][0].used
    ).toBe(false);
  });
});
