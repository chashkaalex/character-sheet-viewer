import { DMG_ROGUE_LV1_SHEET } from './dmg_starter_sheets';
import { LifecycleRunner } from './lifecycle_runner';
import {
  oracleAbilityMod,
  oracleBaseSave,
  oracleCumulativeSkillPoints,
  oracleRogueSneakAttackDice,
  oracleTotalFeatCount
} from './phb35_oracle';

// DMG Table 4-20 average d6 HP progression (6 at Lv 1, then alternating 3 and 4 -> +4/+5 w/ Con +1 => 7, 20, 38, 56, 74, 92)
const ROGUE_HP_ROLLS: Record<number, number> = {
  2: 3, 3: 4, 4: 3,
  5: 4, 6: 3, 7: 4, 8: 3,
  9: 4, 10: 3, 11: 4, 12: 3,
  13: 4, 14: 3, 15: 4, 16: 3,
  17: 4, 18: 3, 19: 4, 20: 3
};

const CORE_11_ROGUE_SKILLS: Record<string, number> = {
  Hide: 1,
  'Move Silently': 1,
  Search: 1,
  'Disable Device': 1,
  'Open Lock': 1,
  Tumble: 1,
  Listen: 1,
  Spot: 1,
  Bluff: 1,
  'Sense Motive': 1,
  'Use Magic Device': 1
};

const ROGUE_LEVEL_FEATS: Record<number, string[]> = {
  3: ['Weapon Finesse'],
  6: ['Combat Reflexes'],
  9: ['Combat Expertise'],
  12: ['Agile'],
  15: ['Acrobatic'],
  18: ['Deft Hands']
};

describe('Track 3 Gold Standard Lifecycle: DMG Table 4-20 Rogue (Level 1 -> 20)', () => {
  let runner: LifecycleRunner;

  beforeEach(() => {
    runner = new LifecycleRunner('dmg_rogue', DMG_ROGUE_LV1_SHEET);
  });

  afterEach(() => {
    runner.dispose();
  });

  test('Evolves Human Rogue from Level 1 to Level 20 matching DMG Table 4-20 & PHB 3.5 Oracle checkpoints', () => {
    // --- CHECKPOINT: LEVEL 1 (DMG p. 123, Table 4-20) ---
    runner.assertDmgCheckpoint({
      label: 'Rogue Lv 1',
      totalLevel: 1,
      classes: [{ name: 'Rogue', level: 1 }],
      hp: { current: 7, max: 7 },
      // Mwk Studded Leather (+3 Armor, ACP 0) + Dex (+2) = AC 15, Touch 12, FF 13
      ac: { normal: 15, touch: 12, flatFooted: 13 },
      saves: {
        Fort: oracleBaseSave('poor', 1) + oracleAbilityMod(13), // +1
        Ref: oracleBaseSave('good', 1) + oracleAbilityMod(15),  // +4
        Will: oracleBaseSave('poor', 1) + oracleAbilityMod(10)  // +0
      },
      baseAbilities: { Str: 12, Dex: 15, Con: 13, Int: 14, Wis: 10, Cha: 8 },
      weapons: [
        { nameContains: 'Masterwork Short Sword', fullAttackSummary: '+2' }, // Exact DMG Table 4-20 Melee!
        { nameContains: 'Masterwork Shortbow', fullAttackSummary: '+3' }     // Exact DMG Table 4-20 Ranged!
      ],
      sneakAttackDice: oracleRogueSneakAttackDice(1), // 1d6
      featCount: oracleTotalFeatCount(1, true),       // 2
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(8, [14], true) // 44
    });

    const advanceRogueTo = (targetLevel: number) => {
      const curLvl = runner.getRep().classes[0].level;
      for (let lvl = curLvl + 1; lvl <= targetLevel; lvl++) {
        runner.grantXpForLevel(lvl, `Heist & dungeon XP reaching Rogue ${lvl}`);
        runner.levelUp({
          className: 'Rogue',
          hpRoll: ROGUE_HP_ROLLS[lvl],
          ...(lvl % 4 === 0 ? { abilityIncrease: 'Dex' as const } : {}),
          skillIncreases: CORE_11_ROGUE_SKILLS,
          feats: ROGUE_LEVEL_FEATS[lvl] || []
        });
      }
    };

    // --- EVOLVE TO LEVEL 4 & EQUIP DMG LV 4 GEAR ---
    advanceRogueTo(4);
    runner.equipFromBackpack('Masterwork Buckler');

    // DMG Table 4-20 Lv 4: HP 20, AC 17 (+3 Dex +3 Armor +1 Buckler), Ranged +7, F/R/W +2/+7/+1, Sneak +2d6
    // With Weapon Finesse taken at Lv 3, Short Sword melee uses Dex (+3) instead of Str (+1) => +7!
    runner.assertDmgCheckpoint({
      label: 'Rogue Lv 4',
      totalLevel: 4,
      classes: [{ name: 'Rogue', level: 4 }],
      hp: { current: 20, max: 20 },
      ac: { normal: 17, touch: 13, flatFooted: 14 },
      saves: { Fort: 2, Ref: 7, Will: 1 },
      baseAbilities: { Dex: 16 },
      weapons: [
        { nameContains: 'Masterwork Short Sword', fullAttackSummary: '+7' },
        { nameContains: 'Masterwork Shortbow', fullAttackSummary: '+7' }
      ],
      sneakAttackDice: oracleRogueSneakAttackDice(4), // 2d6
      featCount: oracleTotalFeatCount(4, true),       // 3
      requiredFeats: ['Weapon Finesse'],
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(8, new Array(4).fill(14), true) // 77
    });

    // --- EVOLVE TO LEVEL 8 & EQUIP DMG LV 8 GEAR ---
    advanceRogueTo(8);
    runner.swapGear(
      ['Masterwork Studded Leather', 'Masterwork Buckler'],
      ['+1 Studded Leather', '+1 Buckler']
    );

    // DMG Table 4-20 Lv 8: HP 38, AC 19, Ranged +10/+5, Finesse Melee +10/+5, F/R/W +3/+9/+2, Sneak +4d6
    runner.assertDmgCheckpoint({
      label: 'Rogue Lv 8',
      totalLevel: 8,
      classes: [{ name: 'Rogue', level: 8 }],
      hp: { current: 38, max: 38 },
      ac: { normal: 19, touch: 13, flatFooted: 16 },
      saves: { Fort: 3, Ref: 9, Will: 2 },
      baseAbilities: { Dex: 17 },
      weapons: [
        { nameContains: 'Masterwork Short Sword', fullAttackSummary: '+10/+5' },
        { nameContains: 'Masterwork Shortbow', fullAttackSummary: '+10/+5' }
      ],
      sneakAttackDice: oracleRogueSneakAttackDice(8), // 4d6
      featCount: oracleTotalFeatCount(8, true),       // 4
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(8, new Array(8).fill(14), true) // 121
    });

    // --- EVOLVE TO LEVEL 12 & EQUIP DMG LV 12 GEAR ---
    advanceRogueTo(12);
    runner.swapGear(
      ['+1 Studded Leather', '+1 Buckler', 'Masterwork Short Sword', 'Masterwork Shortbow'],
      [
        'Gloves of Dexterity +2',
        'Bracers of Armor +2',
        'Amulet of Natural Armor +1',
        'Ring of Protection +1',
        '+2 Buckler',
        '+1 Short Sword',
        '+1 Shortbow'
      ]
    );

    // DMG Table 4-20 Lv 12: HP 56, AC 22 (+5 Dex [20] +2 Bracers +1 Amulet +1 Ring +3 Buckler),
    // Ranged +15/+10, Finesse Melee +15/+10, F/R/W +5/+13/+4, Sneak +6d6
    runner.assertDmgCheckpoint({
      label: 'Rogue Lv 12',
      totalLevel: 12,
      classes: [{ name: 'Rogue', level: 12 }],
      hp: { current: 56, max: 56 },
      ac: { normal: 22, touch: 16, flatFooted: 17 },
      saves: { Fort: 5, Ref: 13, Will: 4 },
      baseAbilities: { Dex: 18 },
      effectiveAbilities: { Dex: 20 },
      weapons: [
        { nameContains: '+1 Short Sword', fullAttackSummary: '+15/+10' },
        { nameContains: '+1 Shortbow', fullAttackSummary: '+15/+10' }
      ],
      sneakAttackDice: oracleRogueSneakAttackDice(12), // 6d6
      featCount: oracleTotalFeatCount(12, true),       // 5
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(8, new Array(12).fill(14), true) // 165
    });

    // --- EVOLVE TO LEVEL 16 & EQUIP DMG LV 16 GEAR ---
    // Note: DMG Table 4-20 at Lv 16 uses Dex 21 (+5 mod; whether Gloves +2 or +4, modifier is +5!),
    // Bracers +4, Amulet +1, Ring +2 (drops Buckler) => AC 10 + 5 + 4 + 1 + 2 = 22!
    advanceRogueTo(16);
    runner.swapGear(
      ['Bracers of Armor +2', 'Ring of Protection +1', '+2 Buckler', '+1 Short Sword'],
      ['Bracers of Armor +4', 'Ring of Protection +2', '+2 Short Sword']
    );

    runner.assertDmgCheckpoint({
      label: 'Rogue Lv 16',
      totalLevel: 16,
      classes: [{ name: 'Rogue', level: 16 }],
      hp: { current: 74, max: 74 },
      ac: { normal: 22, touch: 17, flatFooted: 17 },
      saves: { Fort: 6, Ref: 15, Will: 5 },
      baseAbilities: { Dex: 19 },
      effectiveAbilities: { Dex: 21 },
      weapons: [
        { nameContains: '+2 Short Sword', fullAttackSummary: '+19/+14/+9' },
        { nameContains: '+1 Shortbow', fullAttackSummary: '+18/+13/+8' } // Exact DMG Table 4-20 Lv 16 Ranged!
      ],
      sneakAttackDice: oracleRogueSneakAttackDice(16), // 8d6
      featCount: oracleTotalFeatCount(16, true),       // 6
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(8, new Array(16).fill(14), true) // 209
    });

    // --- EVOLVE TO LEVEL 20 & EQUIP DMG LV 20 CAPSTONE GEAR ---
    advanceRogueTo(20);
    runner.swapGear(
      ['Gloves of Dexterity +2', 'Bracers of Armor +4', '+2 Short Sword', '+1 Shortbow'],
      ['Gloves of Dexterity +6', 'Bracers of Armor +5', '+3 Short Sword', '+3 Shortbow']
    );

    // DMG Table 4-20 Lv 20: HP 92, AC 26 (+8 Dex [26] +5 Bracers +1 Amulet +2 Ring),
    // Ranged +26/+21/+16, Finesse Melee +26/+21/+16, F/R/W +7/+20/+6, Sneak +10d6
    const lv20Rep = runner.assertDmgCheckpoint({
      label: 'Rogue Lv 20',
      totalLevel: 20,
      classes: [{ name: 'Rogue', level: 20 }],
      hp: { current: 92, max: 92 },
      ac: { normal: 26, touch: 20, flatFooted: 18 },
      saves: { Fort: 7, Ref: 20, Will: 6 },
      baseAbilities: { Dex: 20 },
      effectiveAbilities: { Dex: 26 },
      weapons: [
        { nameContains: '+3 Short Sword', fullAttackSummary: '+26/+21/+16' },
        { nameContains: '+3 Shortbow', fullAttackSummary: '+26/+21/+16' }
      ],
      sneakAttackDice: oracleRogueSneakAttackDice(20), // 10d6
      featCount: oracleTotalFeatCount(20, true),       // 8
      totalInvestedSkillPoints: oracleCumulativeSkillPoints(8, new Array(20).fill(14), true), // 253
      skillBonuses: {
        // 23 ranks + Dex +8 = 31 Hide & Move Silently; Tumble = 23 + Dex +8 + Acrobatic +2 + Jump>=5 synergy?
        Hide: 31,
        'Move Silently': 31,
        // Search 23 ranks + Int +2 = 25 (or +2 synergy if 5+ ranks Knowledge architecture; here 25)
        Search: 25
      }
    });

    // Verify weapon sneak attack variant includes +10d6
    const swordLv20 = lv20Rep.weapons.find((w: any) => w.name.includes('+3 Short Sword'));
    expect(swordLv20.sneakDmgValue).toContain('10d6');
  });
});
