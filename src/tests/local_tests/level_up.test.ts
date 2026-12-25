import * as fs from 'fs';
import * as path from 'path';
import { ClassesData } from '../../server/classes_data/classes_general_data';
import { CharacterError } from '../../server/character/character';
import {
  GetCharacterRepByDocId,
  GetLevelUpOptions,
  LevelUpCharacter,
  UpdateXp
} from '../../server/character/character_manipulation';

describe('Track 2 Step 2: D&D 3.5 Level-Up Engine & Decision Logging', () => {
  const TEST_SHEETS_DIR = path.join(__dirname, 'test_character_sheets');
  const TEMP_DIR = path.join(TEST_SHEETS_DIR, 'temp');
  const TEMP_THROR = path.join(TEMP_DIR, 'temp_levelup_thror.txt');
  const TEMP_STARTER = path.join(TEMP_DIR, 'temp_levelup_fighter1.txt');

  beforeAll(() => {
    if (!fs.existsSync(TEMP_DIR)) {
      fs.mkdirSync(TEMP_DIR, { recursive: true });
    }
  });

  afterEach(() => {
    for (const f of [TEMP_THROR, TEMP_STARTER]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  test('1. All 18 registered classes define skillPointsPerLevel', () => {
    expect(ClassesData.size).toBeGreaterThanOrEqual(18);
    for (const [name, cd] of ClassesData.entries()) {
      expect(typeof cd.skillPointsPerLevel).toBe('number');
      expect(cd.skillPointsPerLevel!).toBeGreaterThanOrEqual(2);
      expect(cd.skillPointsPerLevel! % 2).toBe(0);
      if (name === 'Rogue') expect(cd.skillPointsPerLevel).toBe(8);
      if (name === 'Fighter') {
        expect(cd.skillPointsPerLevel).toBe(2);
        expect(cd.bonusFeatLevels).toContain(2);
      }
      if (name === 'Sacred Fist') expect(cd.skillPointsPerLevel).toBe(4);
    }
  });

  test('2. Thror Level 12 -> Level 13 (Sacred Fist 4) enforces XP gate, updates stats, and logs all decisions in Advancement', () => {
    const baseThror = fs.readFileSync(path.join(TEST_SHEETS_DIR, 'thror_test.txt'), 'utf8');
    fs.writeFileSync(TEMP_THROR, `${baseThror.trimEnd()}\n\nAdvancement:\nXP: 77500\n`, 'utf8');

    // Below 78,000 XP -> blocked unless skipXpCheck
    const blocked = LevelUpCharacter(TEMP_THROR, {
      className: 'Sacred Fist',
      hpRoll: 3
    });
    expect(blocked instanceof CharacterError).toBe(true);

    // Add 1000 XP -> crosses 78,000 threshold
    const afterXp = UpdateXp(TEMP_THROR, 1000, 'add', 'Бой в пещерах', '2026-07-18');
    expect(afterXp instanceof CharacterError).toBe(false);
    if (afterXp instanceof CharacterError) return;
    expect(afterXp.advancement?.canLevelUp).toBe(true);

    // Inspect options
    const opts = GetLevelUpOptions(TEMP_THROR);
    expect(opts instanceof CharacterError).toBe(false);
    if (opts instanceof CharacterError) return;
    expect(opts.currentLevel).toBe(12);
    expect(opts.newLevel).toBe(13);
    expect(opts.gainsAbilityIncrease).toBe(false);
    expect(opts.gainsStandardFeat).toBe(false);

    // Level up to Sacred Fist 4 with 5 class-skill ranks (Sacred Fist 4 + 1 Int)
    const leveled = LevelUpCharacter(TEMP_THROR, {
      className: 'Sacred Fist',
      hpRoll: 3, // +2 Con => +5 HP (85 -> 90)
      skillIncreases: {
        Balance: 1,
        Jump: 1,
        Concentration: 1,
        Spellcraft: 1,
        Tumble: 1
      },
      specialAbilities: ['Sacred Flames']
    });

    expect(leveled instanceof CharacterError).toBe(false);
    if (leveled instanceof CharacterError) return;

    const sfClass = leveled.classes.find(c => c.name === 'Sacred Fist');
    expect(sfClass?.level).toBe(4);
    expect(leveled.hp.max).toBe(90);
    expect(leveled.hp.current).toBe(90);
    expect(leveled.skills['Balance']?.score).toBe(10);
    expect(leveled.skills['Tumble']?.score).toBe(11);
    expect(leveled.advancement?.canLevelUp).toBe(false); // Next threshold is now 91,000
    expect(leveled.advancement?.nextLevelXp).toBe(91000);

    // Verify Advancement section documents every single decision taken
    const levelEntries = (leveled.advancement?.entries || []).filter(e => e.kind === 'levelUp');
    expect(levelEntries).toHaveLength(1);
    const entry = levelEntries[0];
    if (entry.kind === 'levelUp') {
      expect(entry.level).toBe(13);
      expect(entry.summary).toContain('Sacred Fist 4');
      expect(entry.summary).toContain('HP +5 (roll 3 + Con +2; 85->90)');
      expect(entry.summary).toContain('Balance +1');
      expect(entry.summary).toContain('Tumble +1');
      expect(entry.summary).toContain('Features: Sacred Flames');
    }
  });

  test('3. Full Level 1 -> Level 4 lifecycle (multiclassing, feats, new skills, retroactive +1 Con HP) logs every level cleanly', () => {
    const starterSheet = [
      'Valen',
      '(Human Fighter 1)',
      'Init: +2; Senses: Listen +0, Spot +0;',
      'BAb: +1; Grapple: +4; Hp: 11/11; Speed: 30 ft.',
      'Attack: +4 Longsword (1d8+3/19-20).',
      'AC: 16 (+2 Dex +4 Armor), Touch 12, Flat-footed 14.',
      'Saves: Fort +3; Ref +2; Will +0.',
      'Str: 16 (+3)',
      'Dex: 14 (+2)',
      'Con: 13 (+1)',
      'Int: 12 (+1)',
      'Wis: 10 (+0)',
      'Cha: 10 (+0)',
      'Statuses:',
      'Feats:',
      'Weapon Focus (Longsword)',
      'Special Abilities:',
      'Bonus Feats',
      'Racial Traits:',
      'Bonus Feat, +1 Skill Point per level.',
      'Bonus Abilities:',
      'Skills:',
      'Climb (Str): 4',
      'Jump (Str): 4',
      'Intimidate (Cha): 4',
      'Battle Gear:',
      'Longsword (1d8/19-20x2, 4 lb.)',
      'Personal Information',
      'Alignment: Neutral Good',
      'Advancement:',
      'XP: 6500'
    ].join('\n');

    fs.writeFileSync(TEMP_STARTER, starterSheet, 'utf8');

    // Level 1 -> Level 2: Fighter 2 (roll 6 + Con 1 = +7 HP => 18/18; 4 skill pts; Fighter bonus feat)
    const lv2 = LevelUpCharacter(TEMP_STARTER, {
      className: 'Fighter',
      hpRoll: 6,
      skillIncreases: { Climb: 1, Jump: 1, Intimidate: 1, Ride: 1 },
      feats: ['Power Attack']
    });
    expect(lv2 instanceof CharacterError).toBe(false);
    if (lv2 instanceof CharacterError) return;
    expect(lv2.hp.max).toBe(18);
    expect(lv2.skills['Ride']?.score).toBe(1);

    // Level 2 -> Level 3: Multiclass into Rogue 1 (roll 5 + Con 1 = +6 HP => 24/24; 10 skill pts; Lv 3 feat)
    const lv3 = LevelUpCharacter(TEMP_STARTER, {
      className: 'Rogue',
      hpRoll: 5,
      skillIncreases: { Hide: 4, 'Move Silently': 4, Tumble: 2 },
      feats: ['Improved Initiative']
    });
    expect(lv3 instanceof CharacterError).toBe(false);
    if (lv3 instanceof CharacterError) return;
    expect(lv3.classes).toEqual([
      { name: 'Fighter', level: 2 },
      { name: 'Rogue', level: 1 }
    ]);
    expect(lv3.hp.max).toBe(24);
    expect(lv3.skills['Hide']?.score).toBe(4);
    expect(lv3.skills['Tumble']?.score).toBe(2);

    // Level 3 -> Level 4: Fighter 3 + Ability +1 Con (13 -> 14, mod +1 -> +2!)
    // Retroactive Con HP = +1 * 3 prior HD = +3; Lv 4 HP = roll 7 + 2 = +9 => Total +12 HP (24 -> 36)!
    const lv4 = LevelUpCharacter(TEMP_STARTER, {
      className: 'Fighter',
      hpRoll: 7,
      abilityIncrease: 'Con',
      skillIncreases: { Climb: 1, Jump: 1, Intimidate: 1, Swim: 1 }
    });
    expect(lv4 instanceof CharacterError).toBe(false);
    if (lv4 instanceof CharacterError) return;

    expect(lv4.classes).toEqual([
      { name: 'Fighter', level: 3 },
      { name: 'Rogue', level: 1 }
    ]);
    expect(lv4.abilities.Con.score).toBe(14);
    expect(lv4.abilities.Con.modifier).toBe(2);
    expect(lv4.hp.max).toBe(36);
    expect(lv4.hp.current).toBe(36);

    const levelLogs = (lv4.advancement?.entries || []).filter(e => e.kind === 'levelUp');
    expect(levelLogs).toHaveLength(3);
    expect(levelLogs[0].rawLine).toContain('Level 2: Fighter 2');
    expect(levelLogs[0].rawLine).toContain('Feat: Power Attack');
    expect(levelLogs[1].rawLine).toContain('Level 3: Rogue 1');
    expect(levelLogs[1].rawLine).toContain('Feat: Improved Initiative');
    expect(levelLogs[2].rawLine).toContain('Level 4: Fighter 3');
    expect(levelLogs[2].rawLine).toContain('retro Con +3');
    expect(levelLogs[2].rawLine).toContain('Ability: +1 Con (13->14)');
  });

  test('4. Rejects invalid HP roll, missing Level 4 ability increase, skill budget overflow, and max rank violation', () => {
    const starterSheet = [
      'Valen',
      '(Human Fighter 3)',
      'Init: +2; Senses: Listen +0, Spot +0;',
      'BAb: +3; Grapple: +6; Hp: 28/28; Speed: 30 ft.',
      'Attack: +6 Longsword (1d8+3/19-20).',
      'AC: 16 (+2 Dex +4 Armor), Touch 12, Flat-footed 14.',
      'Saves: Fort +4; Ref +3; Will +1.',
      'Str: 16 (+3)',
      'Dex: 14 (+2)',
      'Con: 12 (+1)',
      'Int: 10 (+0)',
      'Wis: 10 (+0)',
      'Cha: 10 (+0)',
      'Statuses:',
      'Feats:',
      'Weapon Focus (Longsword)',
      'Special Abilities:',
      'Bonus Feats',
      'Racial Traits:',
      'Bonus Feat, +1 Skill Point per level.',
      'Bonus Abilities:',
      'Skills:',
      'Climb (Str): 6',
      'Battle Gear:',
      'Longsword (1d8/19-20x2, 4 lb.)',
      'Personal Information',
      'Alignment: Neutral Good',
      'Advancement:',
      'XP: 6000'
    ].join('\n');

    fs.writeFileSync(TEMP_STARTER, starterSheet, 'utf8');

    // Missing ability increase at Level 4
    expect(
      LevelUpCharacter(TEMP_STARTER, { className: 'Fighter', hpRoll: 5 }) instanceof CharacterError
    ).toBe(true);

    // Out-of-bounds HP roll (11 on 1d10)
    expect(
      LevelUpCharacter(TEMP_STARTER, { className: 'Fighter', hpRoll: 11, abilityIncrease: 'Str' }) instanceof CharacterError
    ).toBe(true);

    // Budget overflow (Fighter 2 + 0 Int + 1 Human = 3 pts; spending 4)
    expect(
      LevelUpCharacter(TEMP_STARTER, {
        className: 'Fighter',
        hpRoll: 5,
        abilityIncrease: 'Str',
        skillIncreases: { Climb: 1, Jump: 3 }
      }) instanceof CharacterError
    ).toBe(true);

    // Max rank violation (Climb 6 + 2 = 8 > Lv 4 max rank 7)
    expect(
      LevelUpCharacter(TEMP_STARTER, {
        className: 'Fighter',
        hpRoll: 5,
        abilityIncrease: 'Str',
        skillIncreases: { Climb: 2 }
      }) instanceof CharacterError
    ).toBe(true);

    // Sheet remains completely unmodified after rejected calls
    const unchanged = GetCharacterRepByDocId(TEMP_STARTER);
    expect(unchanged instanceof CharacterError).toBe(false);
    if (!(unchanged instanceof CharacterError)) {
      expect(unchanged.classes).toEqual([{ name: 'Fighter', level: 3 }]);
      expect(unchanged.hp.max).toBe(28);
    }
  });
});
