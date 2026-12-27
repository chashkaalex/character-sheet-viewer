import { DMG_FIGHTER_LV1_SHEET } from './dmg_starter_sheets';
import { LifecycleRunner } from './lifecycle_runner';
import {
  oracleAbilityMod,
  oracleBab,
  oracleBaseSave,
  oracleCumulativeSkillPoints,
  oracleIterativeAttackString,
  oracleTotalFeatCount
} from './phb35_oracle';

const FIGHTER_BONUS_FEAT_LEVELS = [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20];

// DMG Table 4-16 average d10 HP progression (10 at Lv 1, then alternating 5 and 6, with 6 at Lv 20 -> base 155, 175 w/ Pink Ioun Stone +2 Con)
const FIGHTER_HP_ROLLS: Record<number, number> = {
  2: 5, 3: 6, 4: 5,
  5: 6, 6: 5, 7: 6, 8: 5,
  9: 6, 10: 5, 11: 6, 12: 5,
  13: 6, 14: 5, 15: 6, 16: 5,
  17: 6, 18: 5, 19: 6, 20: 6
};

// Authentic PHB Fighter feat progression across standard (3,6,9,12,15,18) & Fighter bonus (2,4,6,8,10,12,14,16,18,20) milestones
const FIGHTER_LEVEL_FEATS: Record<number, string[]> = {
  2: ['Weapon Focus (Longsword)'],
  3: ['Great Cleave'],
  4: ['Weapon Specialization (Longsword)'],
  6: ['Blind-Fight', 'Combat Reflexes'],
  8: ['Greater Weapon Focus (Longsword)'],
  9: ['Improved Critical (Longsword)'],
  10: ['Combat Expertise'],
  12: ['Greater Weapon Specialization (Longsword)', 'Quick Draw'],
  14: ['Improved Bull Rush'],
  15: ['Improved Sunder'],
  16: ['Improved Overrun'],
  18: ['Endurance', 'Diehard'],
  20: ['Far Shot']
};

describe('Track 3 Gold Standard Lifecycle: DMG Table 4-16 Fighter (Level 1 -> 20)', () => {
  let runner: LifecycleRunner;

  beforeEach(() => {
    runner = new LifecycleRunner('dmg_fighter', DMG_FIGHTER_LV1_SHEET);
  });

  afterEach(() => {
    runner.dispose();
  });

  test('Evolves Human Fighter from Level 1 to Level 20 matching DMG Table 4-16 & PHB 3.5 Oracle checkpoints', () => {
    // --- CHECKPOINT: LEVEL 1 (DMG p. 117, Table 4-16) ---
    runner.assertDmgCheckpoint({
      label: 'Fighter Lv 1',
      totalLevel: 1,
      classes: [{ name: 'Fighter', level: 1 }],
      hp: { current: 12, max: 12 },
      // Splint Mail (+6, Max Dex +0) + Heavy Steel Shield (+2) = AC 18, Touch 10, FF 18
      ac: { normal: 18, touch: 10, flatFooted: 18 },
      saves: {
        Fort: oracleBaseSave('good', 1) + oracleAbilityMod(14), // +4
        Ref: oracleBaseSave('poor', 1) + oracleAbilityMod(13),  // +1
        Will: oracleBaseSave('poor', 1) + oracleAbilityMod(12)  // +1
      },
      baseAbilities: { Str: 15, Dex: 13, Con: 14, Int: 10, Wis: 12, Cha: 8 },
      weapons: [
        { nameContains: 'Masterwork Longsword', fullAttackSummary: '+4', dmgValue: '1d8 + 2', critValue: '19-20X2' },
        { nameContains: 'Longbow', fullAttackSummary: '+2', dmgValue: '1d8 + 0' }
      ],
      featCount: oracleTotalFeatCount(1, true, FIGHTER_BONUS_FEAT_LEVELS), // 3
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, [10], true) // 12
    });

    const advanceFighterTo = (targetLevel: number) => {
      const curLvl = runner.getRep().classes[0].level;
      for (let lvl = curLvl + 1; lvl <= targetLevel; lvl++) {
        runner.grantXpForLevel(lvl, `Campaign milestone reaching Fighter ${lvl}`);
        runner.levelUp({
          className: 'Fighter',
          hpRoll: FIGHTER_HP_ROLLS[lvl],
          ...(lvl % 4 === 0 ? { abilityIncrease: 'Str' as const } : {}),
          skillIncreases: { Climb: 1, Jump: 1, Intimidate: 1 },
          feats: FIGHTER_LEVEL_FEATS[lvl] || []
        });
      }
    };

    // --- EVOLVE TO LEVEL 4 & EQUIP DMG LV 4 GEAR ---
    advanceFighterTo(4);
    runner.swapGear(
      ['Splint Mail', 'Longbow'],
      ['Full Plate', 'Masterwork Composite Longbow']
    );

    // DMG Table 4-16 Lv 4: HP 34, AC 21, Base Melee +8 (+9 w/ Weapon Focus), Ranged +6, F/R/W +6/+2/+2
    runner.assertDmgCheckpoint({
      label: 'Fighter Lv 4',
      totalLevel: 4,
      classes: [{ name: 'Fighter', level: 4 }],
      hp: { current: 34, max: 34 },
      // Full Plate (+8, Max Dex +1) + Heavy Steel Shield (+2) + Dex (+1) = AC 21, Touch 11, FF 20
      ac: { normal: 21, touch: 11, flatFooted: 20 },
      saves: { Fort: 6, Ref: 2, Will: 2 },
      baseAbilities: { Str: 16 },
      weapons: [
        {
          nameContains: 'Masterwork Longsword',
          fullAttackSummary: oracleIterativeAttackString(oracleBab('full', 4), 8 + 1), // +9 (+8 DMG + 1 WF)
          dmgValue: '1d8 + 5' // Str +3 + Weapon Specialization +2
        },
        {
          nameContains: 'Masterwork Composite Longbow',
          fullAttackSummary: '+6' // Exact DMG Table 4-16 Ranged!
        }
      ],
      featCount: oracleTotalFeatCount(4, true, FIGHTER_BONUS_FEAT_LEVELS), // 6
      requiredFeats: ['Weapon Focus (Longsword)', 'Weapon Specialization (Longsword)'],
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, [10, 10, 10, 10], true) // 21
    });

    // --- EVOLVE TO LEVEL 8 & EQUIP DMG LV 8 GEAR ---
    advanceFighterTo(8);
    runner.swapGear(
      ['Full Plate', 'Heavy Steel Shield', 'Masterwork Longsword'],
      ['+1 Full Plate', '+1 Heavy Steel Shield', '+1 Longsword']
    );

    // DMG Table 4-16 Lv 8: HP 64, AC 23, Base Melee +12/+7 (+14/+9 w/ WF+GWF), Ranged +10/+5, F/R/W +8/+3/+3
    runner.assertDmgCheckpoint({
      label: 'Fighter Lv 8',
      totalLevel: 8,
      classes: [{ name: 'Fighter', level: 8 }],
      hp: { current: 64, max: 64 },
      ac: { normal: 23, touch: 11, flatFooted: 22 },
      saves: { Fort: 8, Ref: 3, Will: 3 },
      baseAbilities: { Str: 17 },
      weapons: [
        {
          nameContains: '+1 Longsword',
          fullAttackSummary: '+14/+9', // DMG +12/+7 + WF (+1) + GWF (+1)
          dmgValue: '1d8 + 6' // Str +3 + +1 enh + WS +2
        },
        {
          nameContains: 'Masterwork Composite Longbow',
          fullAttackSummary: '+10/+5' // Exact DMG Table 4-16 Ranged!
        }
      ],
      featCount: oracleTotalFeatCount(8, true, FIGHTER_BONUS_FEAT_LEVELS) // 9
    });

    // --- EVOLVE TO LEVEL 12 & EQUIP DMG LV 12 GEAR ---
    advanceFighterTo(12);
    runner.swapGear(
      ['+1 Full Plate', '+1 Longsword', 'Masterwork Composite Longbow'],
      ['+2 Full Plate', 'Ring of Protection +1', '+2 Longsword', '+1 Composite Longbow']
    );

    // DMG Table 4-16 Lv 12: HP 94, AC 25, Base Melee +18/+13/+8 (+20/+15/+10 w/ WF+GWF), F/R/W +10/+5/+5
    // Note documented DMG p. 117 errata: Ranged printed "+14/+10/+4", strict PHB BAB +12/+7/+2 + Dex +1 + +1 bow = "+14/+9/+4"!
    runner.assertDmgCheckpoint({
      label: 'Fighter Lv 12',
      totalLevel: 12,
      classes: [{ name: 'Fighter', level: 12 }],
      hp: { current: 94, max: 94 },
      ac: { normal: 25, touch: 12, flatFooted: 24 },
      saves: { Fort: 10, Ref: 5, Will: 5 },
      baseAbilities: { Str: 18 },
      weapons: [
        {
          nameContains: '+2 Longsword',
          fullAttackSummary: '+20/+15/+10',
          dmgValue: '1d8 + 10', // Str +4 + +2 enh + WS (+2) + GWS (+2)
          critValue: '17-20X2'  // Improved Critical (Longsword)
        },
        {
          nameContains: '+1 Composite Longbow',
          fullAttackSummary: oracleIterativeAttackString(oracleBab('full', 12), 14) // "+14/+9/+4"
        }
      ],
      featCount: oracleTotalFeatCount(12, true, FIGHTER_BONUS_FEAT_LEVELS), // 13
      requiredFeats: ['Improved Critical (Longsword)', 'Greater Weapon Specialization (Longsword)']
    });

    // --- EVOLVE TO LEVEL 16 & EQUIP DMG LV 16 GEAR ---
    advanceFighterTo(16);
    runner.swapGear(
      ['+1 Heavy Steel Shield', 'Ring of Protection +1', '+2 Longsword', '+1 Composite Longbow'],
      ['+3 Heavy Steel Shield', 'Amulet of Natural Armor +2', 'Ring of Protection +2', '+3 Longsword', '+2 Composite Longbow']
    );

    // DMG Table 4-16 Lv 16: HP 124, AC 30, Base Melee +23/+18/+13/+8 (+25/+20/+15/+10 w/ WF+GWF), Ranged +19/+14/+9/+4, F/R/W +12/+6/+6
    runner.assertDmgCheckpoint({
      label: 'Fighter Lv 16',
      totalLevel: 16,
      classes: [{ name: 'Fighter', level: 16 }],
      hp: { current: 124, max: 124 },
      ac: { normal: 30, touch: 13, flatFooted: 29 },
      saves: { Fort: 12, Ref: 6, Will: 6 },
      baseAbilities: { Str: 19 },
      weapons: [
        {
          nameContains: '+3 Longsword',
          fullAttackSummary: '+25/+20/+15/+10',
          dmgValue: '1d8 + 11'
        },
        {
          nameContains: '+2 Composite Longbow',
          fullAttackSummary: '+19/+14/+9/+4' // Exact DMG Table 4-16 4-iterative Ranged!
        }
      ],
      featCount: oracleTotalFeatCount(16, true, FIGHTER_BONUS_FEAT_LEVELS) // 16
    });

    // --- EVOLVE TO LEVEL 20 & EQUIP DMG LV 20 CAPSTONE GEAR ---
    advanceFighterTo(20);
    runner.swapGear(
      ['+2 Full Plate', 'Ring of Protection +2', '+3 Longsword'],
      ['+4 Full Plate', 'Ring of Protection +4', 'Belt of Giant Strength +6', 'Pink Rhomboid Ioun Stone', '+4 Longsword']
    );

    // DMG Table 4-16 Lv 20: HP 175 (155 base + 20 from Pink Rhomboid Ioun Stone +2 Con), AC 34,
    // Base Melee +32/+27/+22/+17 (+34/+29/+24/+19 w/ WF+GWF), Ranged +23/+18/+13/+8, F/R/W +15/+7/+7
    runner.assertDmgCheckpoint({
      label: 'Fighter Lv 20',
      totalLevel: 20,
      classes: [{ name: 'Fighter', level: 20 }],
      hp: { max: 175 },
      ac: { normal: 34, touch: 15, flatFooted: 33 },
      saves: { Fort: 15, Ref: 7, Will: 7 },
      baseAbilities: { Str: 20, Con: 14 },
      effectiveAbilities: { Str: 26, Con: 16 },
      weapons: [
        {
          nameContains: '+4 Longsword',
          fullAttackSummary: '+34/+29/+24/+19',
          dmgValue: '1d8 + 16' // Str +8 (26) + +4 enh + WS (+2) + GWS (+2)
        },
        {
          nameContains: '+2 Composite Longbow',
          fullAttackSummary: '+23/+18/+13/+8' // Exact DMG Table 4-16 Lv 20 Ranged!
        }
      ],
      featCount: oracleTotalFeatCount(20, true, FIGHTER_BONUS_FEAT_LEVELS), // 19
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(2, new Array(20).fill(10), true) // 69
    });

    // --- ACTIVE COMBAT & RECOVERY LIFECYCLE AT LEVEL 20 ---
    // Activate Power Attack for 5 -> -5 melee attack, +5 melee damage (one-handed longsword)
    const afterPa = runner.useNumberAction('Power Attack', 5);
    const swordUnderPa = afterPa.weapons.find((w: any) => w.name.includes('+4 Longsword'));
    expect(swordUnderPa.fullAttack.normal.summaryString).toBe('+29/+24/+19/+14');
    expect(swordUnderPa.dmgValue).toBe('1d8 + 21');

    // Take 50 damage in combat, ready & drink Potion of Cure Serious Wounds, and take a Long Rest
    runner.equipFromBackpack('Potion of Cure Serious Wounds');
    const afterHit = runner.inflictDamage(50);
    expect(afterHit.hp.current).toBeLessThan(afterHit.hp.max);
    const afterPotion = runner.usePotion('Potion of Cure Serious Wounds');
    expect(afterPotion.hp.current).toBeGreaterThan(afterHit.hp.current);

    const afterRest = runner.longRest();
    expect(afterRest.statuses).toHaveLength(0);
  });
});
